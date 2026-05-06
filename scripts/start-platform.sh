#!/bin/bash
#
# Salis Platform - Unified Startup Script
#
# This script starts all platform services in the correct order,
# verifies connectivity, and provides status information.
#
# Usage: ./scripts/start-platform.sh [options]
#
# Options:
#   --skip-infra    Skip starting infrastructure (PostgreSQL, Vault)
#   --skip-services Skip starting backend services
#   --skip-ui       Skip starting dashboards
#   --check-only    Only run health checks, don't start services
#   --help          Show this help message
#

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Default options
SKIP_INFRA=false
SKIP_SERVICES=false
SKIP_UI=false
CHECK_ONLY=false

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --skip-infra) SKIP_INFRA=true; shift ;;
        --skip-services) SKIP_SERVICES=true; shift ;;
        --skip-ui) SKIP_UI=true; shift ;;
        --check-only) CHECK_ONLY=true; shift ;;
        --help)
            head -20 "$0" | tail -15
            exit 0
            ;;
        *) echo "Unknown option: $1"; exit 1 ;;
    esac
done

# Print banner
echo ""
echo -e "${BLUE}============================================================${NC}"
echo -e "${BLUE}     SALIS PLATFORM - STARTUP SCRIPT${NC}"
echo -e "${BLUE}============================================================${NC}"
echo ""

# Function to check if a port is in use
check_port() {
    local port=$1
    if lsof -i :$port >/dev/null 2>&1; then
        return 0
    else
        return 1
    fi
}

# Function to wait for a service to be ready
wait_for_service() {
    local name=$1
    local url=$2
    local max_attempts=${3:-30}
    local attempt=1

    while [ $attempt -le $max_attempts ]; do
        if curl -s "$url" >/dev/null 2>&1; then
            echo -e "  ${GREEN}✓${NC} $name is ready"
            return 0
        fi
        sleep 1
        attempt=$((attempt + 1))
    done

    echo -e "  ${RED}✗${NC} $name failed to start"
    return 1
}

# Function to check PostgreSQL
check_postgres() {
    echo -e "\n${YELLOW}Checking PostgreSQL...${NC}"
    if docker exec salis-postgres pg_isready -U salis -d salis_dev >/dev/null 2>&1; then
        echo -e "  ${GREEN}✓${NC} PostgreSQL is running"
        return 0
    else
        echo -e "  ${RED}✗${NC} PostgreSQL is not running"
        return 1
    fi
}

# Function to check Vault
check_vault() {
    echo -e "\n${YELLOW}Checking HashiCorp Vault...${NC}"
    local vault_status=$(curl -s http://localhost:8200/v1/sys/health 2>/dev/null)

    if [ -z "$vault_status" ]; then
        echo -e "  ${RED}✗${NC} Vault is not running"
        return 1
    fi

    local initialized=$(echo "$vault_status" | grep -o '"initialized":[^,]*' | cut -d: -f2)
    local sealed=$(echo "$vault_status" | grep -o '"sealed":[^,]*' | cut -d: -f2)

    if [ "$initialized" == "true" ] && [ "$sealed" == "false" ]; then
        echo -e "  ${GREEN}✓${NC} Vault is running, initialized, and unsealed"
        return 0
    elif [ "$initialized" == "true" ] && [ "$sealed" == "true" ]; then
        echo -e "  ${YELLOW}!${NC} Vault is running but sealed - unsealing..."
        # Try to unseal (assumes dev mode with root token)
        curl -s -X PUT http://localhost:8200/v1/sys/unseal -d '{"key":"dev-root-token"}' >/dev/null 2>&1 || true
        return 0
    else
        echo -e "  ${RED}✗${NC} Vault needs initialization"
        return 1
    fi
}

# Function to start infrastructure
start_infrastructure() {
    echo -e "\n${YELLOW}Starting Infrastructure...${NC}"

    cd "$PROJECT_ROOT/infrastructure/docker"

    # Start PostgreSQL and Vault
    docker compose up -d postgres vault 2>/dev/null || docker-compose up -d postgres vault

    # Wait for PostgreSQL
    echo "  Waiting for PostgreSQL..."
    sleep 3
    local attempt=1
    while [ $attempt -le 30 ]; do
        if docker exec salis-postgres pg_isready -U salis -d salis_dev >/dev/null 2>&1; then
            break
        fi
        sleep 1
        attempt=$((attempt + 1))
    done

    check_postgres || return 1

    # Wait for Vault
    echo "  Waiting for Vault..."
    sleep 2
    check_vault || return 1

    cd "$PROJECT_ROOT"
}

# Function to start backend services
start_services() {
    echo -e "\n${YELLOW}Starting Backend Services...${NC}"

    cd "$PROJECT_ROOT"

    # Start services using pnpm (or npm as fallback)
    if command -v pnpm &> /dev/null; then
        echo "  Using pnpm..."
        pnpm run dev:services &
    else
        echo "  Using npm..."
        # Start each service individually
        (cd services/provider-gateway && npm run dev &)
        (cd services/workflow-service && npm run dev &)
        (cd services/orchestrator && npm run dev &)
        (cd apps/api-gateway && npm run dev &)
    fi

    # Wait for services to start
    echo "  Waiting for services to initialize..."
    sleep 10

    # Check each service
    wait_for_service "API Gateway (3000)" "http://localhost:3000/api/v1/health" 30
    wait_for_service "Provider Gateway (3011)" "http://localhost:3011/health" 30 || true
    wait_for_service "Workflow Service (3002)" "http://localhost:3002/health" 30 || true
    wait_for_service "Orchestrator (3003)" "http://localhost:3003/health" 30 || true
}

# Function to start UI dashboards
start_dashboards() {
    echo -e "\n${YELLOW}Starting Dashboards...${NC}"

    cd "$PROJECT_ROOT"

    # Start Admin Dashboard
    if ! check_port 3010; then
        echo "  Starting Admin Dashboard..."
        (cd apps/admin-dashboard && npm run dev &)
    else
        echo -e "  ${GREEN}✓${NC} Admin Dashboard already running on port 3010"
    fi

    # Start Customer Dashboard
    if ! check_port 3001; then
        echo "  Starting Customer Dashboard..."
        (cd apps/customer-dashboard && npm run dev &)
    else
        echo -e "  ${GREEN}✓${NC} Customer Dashboard already running on port 3001"
    fi

    # Wait for dashboards
    sleep 15
    wait_for_service "Admin Dashboard (3010)" "http://localhost:3010" 30
    wait_for_service "Customer Dashboard (3001)" "http://localhost:3001" 30
}

# Function to run health checks
run_health_checks() {
    echo -e "\n${YELLOW}Running Health Checks...${NC}"

    local all_healthy=true

    # Check infrastructure
    check_postgres || all_healthy=false
    check_vault || all_healthy=false

    # Check services
    echo -e "\n${YELLOW}Checking Services...${NC}"

    if curl -s http://localhost:3000/api/v1/health >/dev/null 2>&1; then
        echo -e "  ${GREEN}✓${NC} API Gateway (3000)"
    else
        echo -e "  ${RED}✗${NC} API Gateway (3000)"
        all_healthy=false
    fi

    if curl -s http://localhost:3011/health >/dev/null 2>&1; then
        echo -e "  ${GREEN}✓${NC} Provider Gateway (3011)"
    else
        echo -e "  ${YELLOW}?${NC} Provider Gateway (3011) - checking via API..."
        if curl -s -H "x-tenant-id: test" http://localhost:3000/api/v1/admin/providers/list >/dev/null 2>&1; then
            echo -e "  ${GREEN}✓${NC} Provider Gateway (via API Gateway)"
        else
            echo -e "  ${RED}✗${NC} Provider Gateway"
            all_healthy=false
        fi
    fi

    # Check dashboards
    echo -e "\n${YELLOW}Checking Dashboards...${NC}"

    if curl -s http://localhost:3010 >/dev/null 2>&1; then
        echo -e "  ${GREEN}✓${NC} Admin Dashboard (3010)"
    else
        echo -e "  ${RED}✗${NC} Admin Dashboard (3010)"
        all_healthy=false
    fi

    if curl -s http://localhost:3001 >/dev/null 2>&1; then
        echo -e "  ${GREEN}✓${NC} Customer Dashboard (3001)"
    else
        echo -e "  ${RED}✗${NC} Customer Dashboard (3001)"
        all_healthy=false
    fi

    # Check database connectivity
    echo -e "\n${YELLOW}Checking Database...${NC}"
    local provider_count=$(curl -s -H "x-tenant-id: 00000000-0000-0000-0000-000000000001" http://localhost:3000/api/v1/admin/providers/list 2>/dev/null | grep -o '"code"' | wc -l)
    if [ "$provider_count" -gt 0 ]; then
        echo -e "  ${GREEN}✓${NC} Database connected ($provider_count providers loaded)"
    else
        echo -e "  ${RED}✗${NC} Database connection issue"
        all_healthy=false
    fi

    if $all_healthy; then
        return 0
    else
        return 1
    fi
}

# Function to print summary
print_summary() {
    echo ""
    echo -e "${BLUE}============================================================${NC}"
    echo -e "${BLUE}     PLATFORM STATUS${NC}"
    echo -e "${BLUE}============================================================${NC}"
    echo ""
    echo -e "  ${GREEN}Dashboard URLs:${NC}"
    echo "    Admin Dashboard:    http://localhost:3010"
    echo "    Customer Dashboard: http://localhost:3001"
    echo ""
    echo -e "  ${GREEN}API Endpoints:${NC}"
    echo "    API Gateway:        http://localhost:3000/api/v1"
    echo "    Provider Gateway:   http://localhost:3011"
    echo "    Workflow Service:   http://localhost:3002"
    echo "    Orchestrator:       http://localhost:3003"
    echo ""
    echo -e "  ${GREEN}Infrastructure:${NC}"
    echo "    PostgreSQL:         localhost:5432"
    echo "    HashiCorp Vault:    http://localhost:8200"
    echo ""
    echo -e "  ${GREEN}Test Tenant:${NC}"
    echo "    ID: 00000000-0000-0000-0000-000000000001"
    echo ""
    echo -e "  ${GREEN}Run Tests:${NC}"
    echo "    npx ts-node scripts/verify-capabilities.ts"
    echo ""
    echo -e "${BLUE}============================================================${NC}"
    echo ""
}

# Main execution
main() {
    cd "$PROJECT_ROOT"

    if $CHECK_ONLY; then
        run_health_checks
        if [ $? -eq 0 ]; then
            echo -e "\n${GREEN}All health checks passed!${NC}"
            print_summary
        else
            echo -e "\n${RED}Some services are not healthy.${NC}"
            exit 1
        fi
        exit 0
    fi

    # Start infrastructure
    if ! $SKIP_INFRA; then
        start_infrastructure || {
            echo -e "${RED}Failed to start infrastructure${NC}"
            exit 1
        }
    fi

    # Start backend services
    if ! $SKIP_SERVICES; then
        start_services || {
            echo -e "${RED}Failed to start services${NC}"
            exit 1
        }
    fi

    # Start dashboards
    if ! $SKIP_UI; then
        start_dashboards || {
            echo -e "${RED}Failed to start dashboards${NC}"
            exit 1
        }
    fi

    # Run health checks
    sleep 5
    run_health_checks

    # Print summary
    print_summary

    echo -e "${GREEN}Platform started successfully!${NC}"
    echo ""
}

main "$@"
