#!/bin/bash
#
# Salis Platform - Database Initialization Script
#
# This script handles production-ready database initialization:
# 1. Validates environment variables
# 2. Waits for PostgreSQL to be ready
# 3. Verifies schema exists (runs init-db.sql if needed)
# 4. Runs any pending migrations from infrastructure/docker/migrations/
# 5. Generates Prisma client
#
# Note: This project uses raw SQL (init-db.sql) for schema management, not Prisma migrations.
# The init-db.sql is normally run by Docker when PostgreSQL starts, but this script
# can run it manually if the schema doesn't exist.
#
# Usage:
#   ./scripts/init-db.sh
#
# Prerequisites:
#   - Node.js 20+
#   - PostgreSQL running and accessible
#   - .env file configured in monorepo root
#

set -e  # Exit on any error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Get script and root directories
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo ""
echo -e "${BLUE}╔════════════════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║          🚀 Salis Platform - Database Initialization           ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════════════════════════╝${NC}"
echo ""

# ==============================================================================
# Step 1: Validate Environment
# ==============================================================================
echo -e "${YELLOW}📋 Step 1/5: Validating environment configuration...${NC}"

cd "$ROOT_DIR/packages/database"

# Check if .env exists
if [ ! -f "$ROOT_DIR/.env" ]; then
  echo -e "${RED}❌ ERROR: .env file not found in $ROOT_DIR${NC}"
  echo ""
  echo "Please create .env with at least:"
  echo "  DATABASE_URL=postgresql://user:pass@localhost:5432/dbname"
  echo "  NODE_ENV=development"
  echo ""
  echo "See docs/DATABASE_SETUP.md for full configuration."
  exit 1
fi

# Run environment validation via Zod schema
if ! npx ts-node -e "require('./src/config')"; then
  echo -e "${RED}❌ Environment validation failed!${NC}"
  echo ""
  echo "Check your .env file for missing or invalid variables."
  echo "See docs/DATABASE_SETUP.md for required configuration."
  exit 1
fi

echo -e "${GREEN}✅ Environment validated successfully${NC}"
echo ""

# ==============================================================================
# Step 2: Wait for Database
# ==============================================================================
echo -e "${YELLOW}⏳ Step 2/5: Waiting for PostgreSQL to be ready...${NC}"

cd "$ROOT_DIR"

# Check if wait-for-db.ts exists
if [ ! -f "$ROOT_DIR/scripts/wait-for-db.ts" ]; then
  echo -e "${RED}❌ ERROR: scripts/wait-for-db.ts not found${NC}"
  echo "Please ensure the wait-for-db.ts script exists."
  exit 1
fi

if ! cd "$ROOT_DIR" && npx ts-node "$ROOT_DIR/scripts/wait-for-db.ts"; then
  echo -e "${RED}❌ Database is not available!${NC}"
  echo ""
  echo "Troubleshooting:"
  echo "  1. Check PostgreSQL is running: docker ps | grep postgres"
  echo "  2. Verify DATABASE_URL in .env matches your database"
  echo "  3. Check network connectivity to database host"
  exit 1
fi

echo -e "${GREEN}✅ Database is ready${NC}"
echo ""

# ==============================================================================
# Step 3: Verify Schema & Generate Client
# ==============================================================================
echo -e "${YELLOW}🔄 Step 3/5: Verifying database schema...${NC}"

cd "$ROOT_DIR/packages/database"

# Docker container name for PostgreSQL
POSTGRES_CONTAINER="salis-postgres"

# Check if we should use docker exec (when psql not available locally)
USE_DOCKER=false
if ! command -v psql &> /dev/null; then
  USE_DOCKER=true
  echo "  (Using Docker container for database operations)"
fi

# Function to run SQL queries
run_sql() {
  if [ "$USE_DOCKER" = true ]; then
    docker exec "$POSTGRES_CONTAINER" psql -U salis -d salis_dev -t -c "$1" 2>/dev/null
  else
    export $(grep -v '^#' "$ROOT_DIR/.env" | grep DATABASE_URL | xargs)
    psql "$DATABASE_URL" -t -c "$1" 2>/dev/null
  fi
}

# Function to run SQL file
run_sql_file() {
  local file_path="$1"
  if [ "$USE_DOCKER" = true ]; then
    # Pipe the file into the container (works for any SQL file, not just mounted ones)
    docker exec -i "$POSTGRES_CONTAINER" psql -U salis -d salis_dev < "$file_path" 2>/dev/null
  else
    export $(grep -v '^#' "$ROOT_DIR/.env" | grep DATABASE_URL | xargs)
    psql "$DATABASE_URL" -f "$file_path" 2>/dev/null
  fi
}

# Verify the schema was created by Docker's init-db.sql
echo "  Checking database schema..."
SCHEMA_CHECK=$(run_sql "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('tenants', 'provider_catalog', 'provider_check_types');" | tr -d ' \n')

if [ "$SCHEMA_CHECK" != "3" ]; then
  echo -e "${YELLOW}⚠️  Schema not found. Running init-db.sql...${NC}"

  # Check if init-db.sql exists
  if [ -f "$ROOT_DIR/infrastructure/docker/init-db.sql" ]; then
    if ! run_sql_file "$ROOT_DIR/infrastructure/docker/init-db.sql"; then
      echo -e "${RED}❌ Failed to run init-db.sql!${NC}"
      echo ""
      echo "Troubleshooting:"
      echo "  1. Check Docker container is running: docker ps | grep $POSTGRES_CONTAINER"
      echo "  2. Verify database credentials match docker-compose.yml"
      echo "  3. Check container logs: docker logs $POSTGRES_CONTAINER"
      exit 1
    fi
    echo -e "${GREEN}  ✅ Schema created from init-db.sql${NC}"
  else
    echo -e "${RED}❌ ERROR: infrastructure/docker/init-db.sql not found${NC}"
    echo "Please ensure the init-db.sql file exists."
    exit 1
  fi
else
  echo -e "${GREEN}  ✅ Schema already exists${NC}"
fi

# ==============================================================================
# Step 4: Run Pending Migrations
# ==============================================================================
echo ""
echo -e "${YELLOW}🔄 Step 4/5: Checking for pending migrations...${NC}"

# Ensure schema_migrations table exists (for databases created before this table was added)
run_sql "CREATE TABLE IF NOT EXISTS public.schema_migrations (name VARCHAR(255) PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW());" > /dev/null 2>&1

MIGRATION_DIR="$ROOT_DIR/infrastructure/docker/migrations"
MIGRATIONS_APPLIED=0

if [ -d "$MIGRATION_DIR" ]; then
  for migration in "$MIGRATION_DIR"/*.sql; do
    [ -f "$migration" ] || continue
    migration_name=$(basename "$migration")

    # Check if migration was already applied
    APPLIED=$(run_sql "SELECT 1 FROM public.schema_migrations WHERE name = '${migration_name}' LIMIT 1;" 2>/dev/null | tr -d ' \n')

    if [ "$APPLIED" != "1" ]; then
      echo "  Applying migration: $migration_name"
      if run_sql_file "$migration"; then
        run_sql "INSERT INTO public.schema_migrations (name) VALUES ('${migration_name}') ON CONFLICT DO NOTHING;" > /dev/null 2>&1
        echo -e "${GREEN}  ✅ Applied: $migration_name${NC}"
        MIGRATIONS_APPLIED=$((MIGRATIONS_APPLIED + 1))
      else
        echo -e "${RED}  ❌ Failed to apply migration: $migration_name${NC}"
        echo "  You may need to apply it manually: psql \$DATABASE_URL < $migration"
        # Don't exit — continue with other migrations
      fi
    fi
  done
fi

if [ "$MIGRATIONS_APPLIED" -eq 0 ]; then
  echo -e "${GREEN}  ✅ All migrations up to date${NC}"
else
  echo -e "${GREEN}  ✅ Applied $MIGRATIONS_APPLIED migration(s)${NC}"
fi

# ==============================================================================
# Step 5: Generate Prisma Client
# ==============================================================================
echo ""
echo -e "${YELLOW}🔄 Step 5/5: Generating Prisma client...${NC}"

cd "$ROOT_DIR/packages/database"

if ! npx prisma generate 2>/dev/null; then
  echo -e "${RED}❌ Prisma client generation failed!${NC}"
  exit 1
fi

echo -e "${GREEN}✅ Prisma client generated${NC}"
echo ""

# ==============================================================================
# Success!
# ==============================================================================
echo -e "${GREEN}╔════════════════════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║          ✅ Database Initialization Complete!                  ║${NC}"
echo -e "${GREEN}╚════════════════════════════════════════════════════════════════╝${NC}"
echo ""
echo "Next steps:"
echo "  • Start services: pnpm dev"
echo "  • View database: npx prisma studio"
echo "  • Seed demo data (dev only): ./scripts/seed-demo.sh"
echo ""
