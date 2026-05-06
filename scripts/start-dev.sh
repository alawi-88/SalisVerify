#!/bin/bash

# Salis Platform - Development Startup Script

echo "========================================"
echo "  Salis Platform - Starting Services"
echo "========================================"

cd "$(dirname "$0")/.."

# Check if Docker is available
if command -v docker &> /dev/null && docker info &> /dev/null; then
    echo "Starting Docker infrastructure..."
    docker compose up -d

    echo "Waiting for services to be ready..."
    sleep 10

    # Seed the database
    echo "Seeding test data..."
    docker exec -i salis-postgres psql -U salis -d salis_db < scripts/seed-test-data.sql 2>/dev/null || true
else
    echo "WARNING: Docker is not running."
    echo "Please start Docker Desktop and run: docker compose up -d"
    echo ""
    echo "Services will start but database operations will fail."
fi

# Install dependencies if needed
if [ ! -d "node_modules" ]; then
    echo "Installing dependencies..."
    npx pnpm install
fi

# Start all services
echo ""
echo "Starting backend services..."
echo ""

# Use npx pnpm to run dev
npx pnpm dev
