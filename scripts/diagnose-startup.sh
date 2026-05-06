#!/bin/bash
#
# Salis Platform - Startup Diagnostics
#
# Run before starting services to catch configuration issues early.
#
# Usage: ./scripts/diagnose-startup.sh
#
# Exit codes:
#   0 - All checks passed (or only warnings)
#   1 - Critical issues found
#

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

CRITICAL=0
WARNINGS=0
PASSED=0

check_pass() {
  echo -e "${GREEN}✅${NC} $1: $2"
  PASSED=$((PASSED + 1))
}

check_warn() {
  echo -e "${YELLOW}⚠️${NC} $1: $2"
  WARNINGS=$((WARNINGS + 1))
}

check_fail() {
  echo -e "${RED}❌${NC} $1: $2"
  CRITICAL=$((CRITICAL + 1))
}

echo ""
echo "🔍 Salis Platform - Startup Diagnostics"
echo ""
echo "══════════════════════════════════════════════════"

# ==============================================================================
# Environment Checks
# ==============================================================================
echo ""
echo "--- Environment ---"

# Check .env exists
if [ -f "$ROOT_DIR/.env" ]; then
  check_pass "Environment File" ".env exists"
else
  check_fail "Environment File" ".env not found in project root"
fi

# Check required env vars
REQUIRED_VARS="DATABASE_URL NODE_ENV JWT_SECRET"
MISSING=""
for VAR in $REQUIRED_VARS; do
  if ! grep -q "^${VAR}=" "$ROOT_DIR/.env" 2>/dev/null; then
    MISSING="$MISSING $VAR"
  fi
done

if [ -n "$MISSING" ]; then
  check_fail "Required Env Vars" "Missing:$MISSING"
else
  check_pass "Required Env Vars" "All required variables present"
fi

# Check optional vars
OPTIONAL_VARS="REDIS_URL VAULT_ADDR"
MISSING_OPT=""
for VAR in $OPTIONAL_VARS; do
  if ! grep -q "^${VAR}=" "$ROOT_DIR/.env" 2>/dev/null; then
    MISSING_OPT="$MISSING_OPT $VAR"
  fi
done

if [ -n "$MISSING_OPT" ]; then
  check_warn "Optional Env Vars" "Missing:$MISSING_OPT"
else
  check_pass "Optional Env Vars" "All optional variables present"
fi

# ==============================================================================
# Port Checks
# ==============================================================================
echo ""
echo "--- Port Availability ---"

check_port() {
  local PORT=$1
  local SERVICE=$2
  if lsof -i:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
    check_fail "Port $PORT" "$SERVICE port in use (run: ./scripts/kill-ports.sh)"
  else
    check_pass "Port $PORT" "Available for $SERVICE"
  fi
}

check_port 3000 "API Gateway"
check_port 3001 "Identity Service"
check_port 3002 "Workflow Service"
check_port 3003 "Orchestrator Engine"
check_port 3004 "Decision Engine"
check_port 3011 "Provider Gateway"

# ==============================================================================
# Build Checks
# ==============================================================================
echo ""
echo "--- Shared Packages ---"

if [ -d "$ROOT_DIR/packages/database/dist" ]; then
  check_pass "Build: packages/database/dist" "Built"
else
  check_fail "Build: packages/database/dist" "Not built - run: pnpm build"
fi

if [ -d "$ROOT_DIR/packages/shared/dist" ]; then
  check_pass "Build: packages/shared/dist" "Built"
else
  check_fail "Build: packages/shared/dist" "Not built - run: pnpm build"
fi

# ==============================================================================
# Docker Checks
# ==============================================================================
echo ""
echo "--- Infrastructure ---"

# Check Docker containers
if command -v docker &> /dev/null; then
  RUNNING=$(docker ps --format "{{.Names}}" 2>/dev/null || echo "")

  if echo "$RUNNING" | grep -q "salis-postgres"; then
    check_pass "Docker: salis-postgres" "Running"
  else
    check_fail "Docker: salis-postgres" "Not running (run: docker-compose up -d postgres)"
  fi

  if echo "$RUNNING" | grep -q "salis-redis"; then
    check_pass "Docker: salis-redis" "Running"
  else
    check_warn "Docker: salis-redis" "Not running (run: docker-compose up -d redis)"
  fi
else
  check_warn "Docker" "Docker not available"
fi

# ==============================================================================
# Database Connection Check
# ==============================================================================
# Load DATABASE_URL from .env
if [ -f "$ROOT_DIR/.env" ]; then
  export $(grep -v '^#' "$ROOT_DIR/.env" | grep DATABASE_URL | xargs)
fi

if [ -n "$DATABASE_URL" ]; then
  # Use docker to test PostgreSQL connection
  if docker exec salis-postgres psql -U salis -d salis_dev -c "SELECT 1" >/dev/null 2>&1; then
    check_pass "PostgreSQL" "Connected"
  else
    check_fail "PostgreSQL" "Connection failed - check if container is healthy"
  fi
else
  check_fail "PostgreSQL" "DATABASE_URL not set"
fi

# ==============================================================================
# Summary
# ==============================================================================
echo ""
echo "══════════════════════════════════════════════════"
echo ""
echo "Summary: $PASSED passed, $WARNINGS warnings, $CRITICAL critical"

if [ $CRITICAL -gt 0 ]; then
  echo ""
  echo -e "${RED}❌ $CRITICAL critical issue(s) found. Fix before starting services.${NC}"
  echo ""
  echo "Quick fixes:"
  echo "  - Ports in use: ./scripts/kill-ports.sh"
  echo "  - Missing builds: pnpm build"
  echo "  - Docker: docker-compose up -d postgres redis"
  echo ""
  exit 1
elif [ $WARNINGS -gt 0 ]; then
  echo ""
  echo -e "${YELLOW}⚠️  $WARNINGS warning(s). Services may start with reduced functionality.${NC}"
  echo ""
  exit 0
else
  echo ""
  echo -e "${GREEN}✅ All checks passed. Ready to start services.${NC}"
  echo ""
  exit 0
fi
