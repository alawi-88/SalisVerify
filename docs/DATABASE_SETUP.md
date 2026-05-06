# Salis Platform - Database Setup Guide

This guide covers database initialization, configuration, and management for the Salis verification platform.

## Prerequisites

- **PostgreSQL 16+** - Primary database
- **Node.js 20+** - Runtime for migrations
- **pnpm 8.12+** - Package manager
- **Docker** (optional) - For local development

## Quick Start

```bash
# 1. Start infrastructure (Docker)
docker-compose up -d postgres redis vault

# 2. Initialize database
./scripts/init-db.sh

# 3. Start services
pnpm dev
```

## Environment Configuration

Create a `.env` file in the **monorepo root** (not in individual services):

```env
# Required - Application will crash if missing
DATABASE_URL=postgresql://salis:salis_dev_password@localhost:5432/salis_dev
NODE_ENV=development

# Optional - Sensible defaults provided
DATABASE_POOL_SIZE=10           # Connection pool size (1-100)
DATABASE_CONNECTION_TIMEOUT=10000   # Connection timeout in ms
DATABASE_RETRY_ATTEMPTS=5       # Retry attempts on connection failure
DATABASE_RETRY_DELAY=1000       # Initial retry delay in ms (exponential backoff)
```

### Environment Variables Reference

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | Yes | - | PostgreSQL connection string |
| `NODE_ENV` | No | `development` | Environment (development/staging/production) |
| `DATABASE_POOL_SIZE` | No | `10` | Max connections in pool |
| `DATABASE_CONNECTION_TIMEOUT` | No | `10000` | Connection timeout (ms) |
| `DATABASE_RETRY_ATTEMPTS` | No | `5` | Connection retry attempts |
| `DATABASE_RETRY_DELAY` | No | `1000` | Initial retry delay (ms) |
| `DATABASE_WAIT_TIMEOUT` | No | `60` | Max wait time for DB ready (s) |

## Database Initialization

### Using the Init Script (Recommended)

```bash
./scripts/init-db.sh
```

This script:
1. Validates environment variables (fails fast if missing)
2. Waits for PostgreSQL to accept connections
3. Runs Prisma migrations (`prisma migrate deploy`)
4. Does NOT seed any data

### Manual Initialization

```bash
# Generate Prisma client
cd packages/database
npx prisma generate

# Apply migrations
npx prisma migrate deploy

# Check status
npx prisma migrate status
```

## Multi-Tenancy Architecture

Salis uses **schema-per-tenant** isolation:

```
PostgreSQL Database
├── public (shared)
│   ├── tenants
│   ├── provider_catalog
│   └── admin_users
├── tenant_abc123 (Tenant A)
│   ├── users
│   ├── workflows
│   └── verifications
└── tenant_def456 (Tenant B)
    └── ... (same structure)
```

### Using Tenant Context in Code

```typescript
import { withTenantContext, getClient } from '@salis/database';

// Preferred: Async tenant context
const users = await withTenantContext('tenant-uuid', async () => {
  const client = await getClient();
  return client.$queryRaw`SELECT * FROM users`;
});

// For service startup
import { ensureConnected, healthCheck } from '@salis/database';

async function bootstrap() {
  await ensureConnected(); // Throws if can't connect

  if (await healthCheck()) {
    console.log('Database is healthy');
  }
}
```

## Migration Workflow

### Creating a New Migration

```bash
cd packages/database

# Create migration (development only)
npx prisma migrate dev --name your_migration_name
```

### Applying Migrations (Production)

```bash
# Using init script
./scripts/init-db.sh

# Or manually
cd packages/database
npx prisma migrate deploy
```

### Migration Best Practices

1. **Never use `prisma db push` in production** - It's for prototyping only
2. **Always test migrations locally** before deploying
3. **Make migrations reversible** when possible
4. **Review generated SQL** before applying

## Connection Resilience

The database client includes built-in resilience:

- **Exponential backoff retry**: 1s → 2s → 4s → 8s → 16s
- **Connection validation**: Tests connection before returning client
- **Health checks**: Built-in health check endpoint
- **Graceful shutdown**: Proper cleanup on SIGINT/SIGTERM

### Example Service Integration

```typescript
import {
  ensureConnected,
  healthCheck,
  disconnect,
  databaseConfig
} from '@salis/database';

// On startup
async function onModuleInit() {
  console.log(`Connecting to database (pool size: ${databaseConfig.DATABASE_POOL_SIZE})`);
  await ensureConnected();
}

// Health endpoint
async function checkHealth() {
  return {
    database: await healthCheck(),
    poolSize: databaseConfig.DATABASE_POOL_SIZE,
  };
}

// On shutdown
async function onModuleDestroy() {
  await disconnect();
}
```

## Troubleshooting

### "DATABASE_URL is missing"

```
🚨 FATAL: Environment Validation Failed
  ❌ DATABASE_URL: Required
```

**Solution**: Create `.env` file in monorepo root with valid `DATABASE_URL`.

### "Connection refused"

```
⚠️ DB connection attempt 1/5 failed. Retrying in 1000ms...
```

**Solutions**:
1. Check PostgreSQL is running: `docker ps | grep postgres`
2. Verify connection string matches Docker config
3. Check port is not blocked by firewall
4. Ensure database exists: `docker exec salis-postgres psql -U salis -l`

### "Relation does not exist"

```
ERROR: relation "users" does not exist
```

**Solutions**:
1. Run migrations: `./scripts/init-db.sh`
2. Check migration status: `npx prisma migrate status`
3. Ensure tenant schema exists for the tenant ID

### "Cannot switch tenant context"

```
Cannot switch tenant context from tenant_abc to tenant_xyz in nested call
```

**Solution**: Each request should use a single tenant context. Avoid nesting `withTenantContext` calls with different tenant IDs.

### Migration Failed

```
❌ Migration failed!
```

**Solutions**:
1. Check migration status: `npx prisma migrate status`
2. View failed migration: Check `packages/database/prisma/migrations/`
3. For development, reset: `npx prisma migrate reset` (⚠️ destroys data)
4. For production, fix manually and mark resolved: `npx prisma migrate resolve`

## Docker Development

### Starting Infrastructure

```bash
# All services
docker-compose up -d

# Just database
docker-compose up -d postgres

# With logs
docker-compose up postgres
```

### Accessing PostgreSQL

```bash
# Via Docker
docker exec -it salis-postgres psql -U salis -d salis_dev

# Via local psql
psql postgresql://salis:salis_dev_password@localhost:5432/salis_dev
```

### Viewing Tables

```sql
-- List all schemas
\dn

-- List tables in tenant schema
SET search_path TO tenant_00000000_0000_0000_0000_000000000001;
\dt

-- Query tenant users
SELECT * FROM users;
```

## Production Checklist

- [ ] `DATABASE_URL` uses secure credentials
- [ ] `NODE_ENV=production`
- [ ] Connection pooling configured appropriately
- [ ] Migrations tested in staging first
- [ ] Backup strategy in place
- [ ] Monitoring and alerting configured
- [ ] Connection retry settings appropriate for infrastructure

## API Reference

### Configuration (`@salis/database`)

```typescript
import { databaseConfig, isProduction, isDevelopment } from '@salis/database';

databaseConfig.DATABASE_URL        // Connection string
databaseConfig.DATABASE_POOL_SIZE  // Pool size
databaseConfig.NODE_ENV            // Environment
isProduction                       // Boolean helper
isDevelopment                      // Boolean helper
```

### Client Functions

```typescript
import {
  getClient,           // Async: Get connected Prisma client
  ensureConnected,     // Async: Ensure connection (throws on failure)
  healthCheck,         // Async: Returns true if healthy
  disconnect,          // Async: Graceful shutdown
  isConnectionHealthy, // Sync: Current connection status
} from '@salis/database';
```

### Tenant Context

```typescript
import {
  withTenantContext,    // Execute callback in tenant schema
  setTenantContext,     // Manually set tenant schema
  resetTenantContext,   // Reset to public schema
  getCurrentTenantId,   // Get current tenant ID
  isInTenantContext,    // Check if in tenant context
} from '@salis/database';
```
