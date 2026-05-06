#!/bin/bash

# Salis Platform Development Startup Script
# This script starts all services with proper environment variables
# and ensures infrastructure (Docker) is ready before starting apps
#
# Usage:
#   ./dev.sh           - Full restart with cache clearing (default)
#   ./dev.sh --no-cache - Quick restart without clearing caches

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"

# Parse command line arguments
CLEAR_CACHE=true
while [[ "$#" -gt 0 ]]; do
  case $1 in
    --no-cache) CLEAR_CACHE=false ;;
    -h|--help)
      echo "Usage: ./dev.sh [OPTIONS]"
      echo ""
      echo "Options:"
      echo "  --no-cache    Skip clearing caches (faster restart)"
      echo "  -h, --help    Show this help message"
      exit 0
      ;;
    *) echo "Unknown option: $1. Use --help for usage."; exit 1 ;;
  esac
  shift
done

echo "=================================="
echo "  Salis Platform Dev Startup"
echo "=================================="
echo ""

# Load environment variables from .env file
if [ -f "$ROOT_DIR/.env" ]; then
  # Read each line, skip comments and empty lines, export variables
  while IFS= read -r line || [ -n "$line" ]; do
    # Skip empty lines and comments
    if [ -n "$line" ] && [ "${line:0:1}" != "#" ]; then
      export "$line"
    fi
  done < "$ROOT_DIR/.env"
  echo "✓ Loaded environment from .env"
else
  echo "⚠ No .env file found, using defaults"
  export DATABASE_URL="postgresql://salis:salis_dev_password@localhost:5432/salis_dev"
  export REDIS_URL="redis://localhost:6379"
  export VAULT_ADDR="http://localhost:8200"
  export VAULT_TOKEN="dev-token"
fi

# Port assignments (fixed)
export API_GATEWAY_PORT=3000
export DASHBOARD_PORT=3001
export WORKFLOW_SERVICE_PORT=3002
export ORCHESTRATOR_ENGINE_PORT=3003
export DECISION_ENGINE_PORT=3004
export IDENTITY_SERVICE_PORT=3005
export FORM_FLOW_SERVICE_PORT=3006
export ADMIN_DASHBOARD_PORT=3010
export PROVIDER_GATEWAY_PORT=3011
export MOCK_PROVIDERS_PORT=3020

# ============================================
# PHASE 0: Clear Caches
# ============================================
if [ "$CLEAR_CACHE" = true ]; then
  echo ""
  echo "Phase 0: Clearing caches..."
  echo "------------------------------------------"

  # Clear Next.js caches for both dashboards
  if [ -d "$ROOT_DIR/apps/customer-dashboard/.next" ]; then
    rm -rf "$ROOT_DIR/apps/customer-dashboard/.next"
    echo "✓ Cleared customer dashboard cache"
  else
    echo "  Customer dashboard cache already clean"
  fi

  if [ -d "$ROOT_DIR/apps/admin-dashboard/.next" ]; then
    rm -rf "$ROOT_DIR/apps/admin-dashboard/.next"
    echo "✓ Cleared admin dashboard cache"
  else
    echo "  Admin dashboard cache already clean"
  fi

  # Clear NestJS dist folders to ensure fresh builds
  CLEARED_BACKENDS=0
  for location in apps services; do
    for service in api-gateway workflow-service orchestrator-engine provider-gateway identity-service decision-engine form-flow-service; do
      if [ -d "$ROOT_DIR/$location/$service/dist" ]; then
        rm -rf "$ROOT_DIR/$location/$service/dist"
        CLEARED_BACKENDS=$((CLEARED_BACKENDS + 1))
      fi
    done
  done
  if [ $CLEARED_BACKENDS -gt 0 ]; then
    echo "✓ Cleared $CLEARED_BACKENDS backend service cache(s)"
  else
    echo "  Backend caches already clean"
  fi
else
  echo ""
  echo "Phase 0: Skipping cache clear (--no-cache flag)"
  echo "------------------------------------------"
fi

# ============================================
# PHASE 1: Ensure Docker Infrastructure
# ============================================
echo ""
echo "Phase 1: Checking Docker infrastructure..."
echo "------------------------------------------"

# Check if Docker is running
if ! docker info >/dev/null 2>&1; then
  echo "✗ Docker is not running. Please start Docker Desktop and try again."
  exit 1
fi
echo "✓ Docker is running"

# Check if PostgreSQL container exists and is running
if ! docker ps --format '{{.Names}}' | grep -q "salis-postgres"; then
  echo "Starting Docker containers..."
  cd "$ROOT_DIR"
  docker-compose up -d
  echo "Waiting for containers to initialize..."
  sleep 5
else
  echo "✓ Docker containers already running"
fi

# ============================================
# PHASE 2: Wait for PostgreSQL to be ready
# ============================================
echo ""
echo "Phase 2: Waiting for PostgreSQL..."
echo "------------------------------------------"

MAX_ATTEMPTS=30
ATTEMPT=1
while [ $ATTEMPT -le $MAX_ATTEMPTS ]; do
  if docker exec salis-postgres pg_isready -U salis -d salis_dev >/dev/null 2>&1; then
    echo "✓ PostgreSQL is ready (attempt $ATTEMPT)"
    break
  fi
  echo "  Waiting for PostgreSQL... ($ATTEMPT/$MAX_ATTEMPTS)"
  sleep 1
  ATTEMPT=$((ATTEMPT + 1))
done

if [ $ATTEMPT -gt $MAX_ATTEMPTS ]; then
  echo "✗ PostgreSQL failed to start after $MAX_ATTEMPTS seconds"
  echo "  Try: docker-compose logs postgres"
  exit 1
fi

# Verify we can actually query the database
echo "Verifying database connection..."
if docker exec salis-postgres psql -U salis -d salis_dev -c "SELECT 1" >/dev/null 2>&1; then
  echo "✓ Database connection verified"
else
  echo "✗ Cannot connect to database"
  echo "  Try: docker-compose logs postgres"
  exit 1
fi

# ============================================
# PHASE 3: Clean up existing Node processes
# ============================================
echo ""
echo "Phase 3: Cleaning up existing processes..."
echo "------------------------------------------"

# Function to check if a port is in use
check_port() {
  lsof -i :$1 >/dev/null 2>&1
}

# Function to kill process on port
kill_port() {
  local port=$1
  local pid=$(lsof -t -i :$port 2>/dev/null)
  if [ -n "$pid" ]; then
    echo "  Killing process on port $port (PID: $pid)"
    kill $pid 2>/dev/null || true
    sleep 1
  fi
}

kill_port 3000
kill_port 3001
kill_port 3002
kill_port 3003
kill_port 3004
kill_port 3005
kill_port 3006
kill_port 3010
kill_port 3011
kill_port 3020
echo "✓ Ports cleared"

# Create log directory
LOG_DIR="$ROOT_DIR/logs"
mkdir -p "$LOG_DIR"

# ============================================
# PHASE 4: Start Node.js Services
# ============================================
echo ""
echo "Phase 4: Starting Node.js services..."
echo "------------------------------------------"

# Start API Gateway
echo "Starting API Gateway on port $API_GATEWAY_PORT..."
cd "$ROOT_DIR/apps/api-gateway"
nohup npm run dev > "$LOG_DIR/api-gateway.log" 2>&1 &
sleep 2

# Start Workflow Service
echo "Starting Workflow Service on port $WORKFLOW_SERVICE_PORT..."
cd "$ROOT_DIR/services/workflow-service"
nohup npm run dev > "$LOG_DIR/workflow-service.log" 2>&1 &
sleep 2

# Start Orchestrator Engine
echo "Starting Orchestrator Engine on port $ORCHESTRATOR_ENGINE_PORT..."
cd "$ROOT_DIR/services/orchestrator-engine"
nohup npm run dev > "$LOG_DIR/orchestrator.log" 2>&1 &
sleep 2

# Start Provider Gateway
echo "Starting Provider Gateway on port $PROVIDER_GATEWAY_PORT..."
cd "$ROOT_DIR/services/provider-gateway"
nohup npm run dev > "$LOG_DIR/provider-gateway.log" 2>&1 &
sleep 2

# Start Decision Engine
echo "Starting Decision Engine on port $DECISION_ENGINE_PORT..."
cd "$ROOT_DIR/services/decision-engine"
nohup npm run dev > "$LOG_DIR/decision-engine.log" 2>&1 &
sleep 2

# Start Identity Service
echo "Starting Identity Service on port $IDENTITY_SERVICE_PORT..."
cd "$ROOT_DIR/services/identity-service"
nohup npm run dev > "$LOG_DIR/identity-service.log" 2>&1 &
sleep 2

# Start Form Flow Service
echo "Starting Form Flow Service on port $FORM_FLOW_SERVICE_PORT..."
cd "$ROOT_DIR/services/form-flow-service"
nohup npm run dev > "$LOG_DIR/form-flow-service.log" 2>&1 &
sleep 2

# Start Mock Providers
echo "Starting Mock Providers on port $MOCK_PROVIDERS_PORT..."
cd "$ROOT_DIR/apps/mock-providers"
nohup npm run dev > "$LOG_DIR/mock-providers.log" 2>&1 &
sleep 2

# Start Customer Dashboard
echo "Starting Customer Dashboard on port $DASHBOARD_PORT..."
cd "$ROOT_DIR/apps/customer-dashboard"
nohup npm run dev > "$LOG_DIR/dashboard.log" 2>&1 &
sleep 3

# Start Admin Dashboard
echo "Starting Admin Dashboard on port $ADMIN_DASHBOARD_PORT..."
cd "$ROOT_DIR/apps/admin-dashboard"
nohup npm run dev > "$LOG_DIR/admin-dashboard.log" 2>&1 &
sleep 3

# ============================================
# PHASE 5: Verify Services
# ============================================
echo ""
echo "Phase 5: Verifying services..."
echo "------------------------------------------"
sleep 5

# Check service with retry
check_service() {
  local name=$1
  local port=$2
  local max_attempts=10

  for i in $(seq 1 $max_attempts); do
    if check_port $port; then
      echo "✓ $name running on http://localhost:$port"
      return 0
    fi
    sleep 1
  done

  echo "✗ $name FAILED to start on port $port"
  echo "  Check logs: $LOG_DIR/$(echo $name | tr '[:upper:]' '[:lower:]' | tr ' ' '-').log"
  return 1
}

echo ""
check_service "API Gateway" 3000
check_service "Customer Dashboard" 3001
check_service "Workflow Service" 3002
check_service "Orchestrator Engine" 3003
check_service "Decision Engine" 3004
check_service "Identity Service" 3005
check_service "Form Flow Service" 3006
check_service "Admin Dashboard" 3010
check_service "Provider Gateway" 3011
check_service "Mock Providers" 3020

echo ""
echo "=================================="
echo "  Startup Complete!"
echo "=================================="
echo ""
echo "Customer Dashboard:  http://localhost:3001"
echo "Admin Dashboard:     http://localhost:3010"
echo "API Gateway:         http://localhost:3000/api/v1"
echo "Mock Providers:      http://localhost:3020"
echo ""
echo "Logs directory: $LOG_DIR"
echo "Stop all: pkill -f 'nest start|next dev'"
echo ""
