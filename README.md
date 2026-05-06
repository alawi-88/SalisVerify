# Salis Verification Platform

Enterprise identity verification and fraud prevention orchestration platform with **BYOK (Bring Your Own Keys)** support. Orchestrates multiple provider APIs to verify business (KYB) and individual (KYC) information with configurable workflows, decision rules, and embeddable form flows.

## Quick Start

```bash
# Install dependencies
pnpm install

# Start infrastructure (PostgreSQL, Redis, Vault, Elasticsearch, MinIO, MailHog)
pnpm docker:up

# Copy environment file
cp .env.example .env

# Generate Prisma client and run migrations
pnpm db:generate && pnpm db:migrate

# Start all services
pnpm dev
```

## Project Structure

```
salis-platform/
├── apps/
│   ├── api-gateway/            # Main API gateway (port 3000)
│   ├── admin-dashboard/        # Salis internal admin UI (port 3010)
│   ├── customer-dashboard/     # Tenant customer UI (port 3001)
│   └── mock-providers/         # Mock provider server for testing (port 3020)
├── services/
│   ├── identity-service/       # Auth, JWT, MFA, user management (port 3005)
│   ├── workflow-service/       # Workflow management (port 3002)
│   ├── orchestrator-engine/    # Workflow execution (port 3003)
│   ├── decision-engine/        # Rule evaluation (port 3004)
│   ├── form-flow-service/      # Form flow management & execution (port 3006)
│   └── provider-gateway/       # Provider integrations + BYOK (port 3011)
├── packages/
│   ├── database/               # Prisma schema & client
│   ├── shared/                 # Shared types & utilities
│   └── embed-sdk/              # Embeddable form SDK
├── infrastructure/
│   └── docker/                 # Docker configs, init SQL, seeds
├── scripts/                    # Dev and test scripts
└── docs/                       # Documentation
```

## Services

| Service | Port | Description |
|---------|------|-------------|
| API Gateway | 3000 | Main API entry point, routing, CORS, authentication |
| Customer Dashboard | 3001 | Next.js tenant-facing UI (subdomain-based routing) |
| Workflow Service | 3002 | Workflow CRUD and state management |
| Orchestrator Engine | 3003 | Workflow execution, provider calls, rule evaluation |
| Decision Engine | 3004 | Rule evaluation logic |
| Identity Service | 3005 | Authentication, JWT, MFA, user management |
| Form Flow Service | 3006 | Form flow builder, submissions, pipeline execution |
| Admin Dashboard | 3010 | Next.js internal admin UI |
| Provider Gateway | 3011 | Provider API integrations, BYOK credential management |
| Mock Providers | 3020 | Mock provider server for testing (Wathiq, etc.) |

## Infrastructure (Docker)

| Service | Port(s) | Purpose |
|---------|---------|---------|
| PostgreSQL | 5432 | Primary database (schema-per-tenant) |
| Redis | 6379 | Caching, sessions, token blacklist |
| HashiCorp Vault | 8200 | Secrets management, BYOK encryption |
| Elasticsearch | 9200 | Search and audit logging |
| MinIO | 9000, 9001 | S3-compatible object storage |
| MailHog | 1025 (SMTP), 8025 (UI) | Email testing |

## Staging Deployment

The platform is deployed to staging using **Railway** (backend), **Vercel** (frontend), and **Neon** (PostgreSQL).

### Live URLs

| Service | URL |
|---------|-----|
| API Gateway | https://salisapi-gateway-production.up.railway.app |
| Admin Dashboard | https://salis-admin-dashboard.vercel.app |
| Customer Dashboard | https://salis-customer-dashboard.vercel.app |

All 7 backend services + Redis run on Railway with private networking (`<service>.railway.internal`). The database is hosted on Neon PostgreSQL.

### Deployment Stack

| Component | Platform | Branch |
|-----------|----------|--------|
| Backend Services (7) | Railway (Docker) | `develop` |
| Mock Providers | Railway (Docker) | `develop` |
| Redis | Railway (Docker image) | - |
| Admin Dashboard | Vercel (Next.js) | `develop` |
| Customer Dashboard | Vercel (Next.js) | `develop` |
| PostgreSQL | Neon | - |

## Deployment Guide

### Prerequisites
- Railway account + API token
- Vercel account + API token
- Neon PostgreSQL database

### 1. Database Setup (Neon)
```bash
# Run init SQL to create schema and seed providers
psql $DATABASE_URL < infrastructure/docker/init-db.sql
```

### 2. Backend Deployment (Railway)
- Connect GitHub repo (`alzaid92/salis-platform`, branch `develop`)
- Create a service for each microservice with its Dockerfile path (e.g., `apps/api-gateway/Dockerfile`)
- Add a Redis service (image: `redis:7-alpine`)
- Set environment variables on each service (see `.env.production` for the full list)
- Services communicate via Railway private networking (`<service-name>.railway.internal:<port>`)

### 3. Frontend Deployment (Vercel)
- Connect GitHub repo, set production branch to `develop`
- Root directory: `apps/admin-dashboard` or `apps/customer-dashboard`
- Build uses Turborepo via `vercel.json`: `cd ../.. && npx turbo build --filter=@salis/<app>`
- Set `NEXT_PUBLIC_API_URL` to the Railway API gateway public URL

### Dockerfiles
All backend services use **single-stage** Docker builds (pnpm symlinks break multi-stage COPY):
```dockerfile
FROM node:20-alpine
RUN apk add --no-cache openssl
RUN corepack enable && corepack prepare pnpm@8.12.0 --activate
WORKDIR /app
# Install deps, copy source, build with pnpm exec, run with node dist/main.js
```

## Environment Variables

See `.env.example` for the complete template. Key categories:

| Category | Variables |
|----------|-----------|
| Database | `DATABASE_URL`, `DATABASE_POOL_SIZE` |
| Redis | `REDIS_URL` |
| Vault | `VAULT_ADDR`, `VAULT_TOKEN`, `VAULT_MOUNT_PATH` |
| Auth | `JWT_SECRET`, `JWT_EXPIRES_IN`, `ENCRYPTION_MASTER_KEY` |
| Services | `ORCHESTRATOR_URL`, `WORKFLOW_SERVICE_URL`, etc. |
| Frontend | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_NAME` |
| Email | `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` |
| Internal | `INTERNAL_SERVICE_SECRET`, `PLATFORM_SECRETS_MASTER_KEY` |
| CORS | `CORS_ALLOWED_ORIGINS` |

## Development

```bash
# Start all services
pnpm dev

# Run a specific service
pnpm --filter @salis/api-gateway dev
pnpm --filter @salis/identity-service dev

# Database operations
pnpm db:generate          # Generate Prisma client
pnpm db:migrate           # Run migrations
pnpm --filter @salis/database db:studio  # Open Prisma Studio

# Build all
pnpm build

# Run tests
pnpm test
```

## Architecture

- **Multi-tenancy**: Schema-per-tenant isolation in PostgreSQL
- **Security**: AES-256-GCM encryption, JWT + MFA, refresh tokens
- **BYOK**: Envelope encryption with HashiCorp Vault
- **Forms**: Embeddable form flows with pipeline-based enrichment and decision rules
- **Providers**: Pluggable provider adapters with raw response mode

## BYOK (Bring Your Own Keys)

Customers can use their own API credentials for verification providers:

1. Credentials encrypted with tenant-specific keys (envelope encryption)
2. Stored in HashiCorp Vault
3. Decrypted only at execution time
4. Salis admins cannot access customer credentials

## Supported Providers

| Provider | Type | Operations |
|----------|------|-----------|
| Wathiq | Saudi CR | Business verification (info, fullinfo, status, owners, managers) |
| mock_wathiq | Mock | Testing provider mirroring Wathiq API |
| Veriphone | Phone | Phone number verification |
| Equifax | Credit | Credit Report, Identity Check, KYC |
| Experian | Credit | Credit Report, Business Report |
| Veriff | Identity | Document Verification, Face Match |
| OFAC | Compliance | Sanctions Screening |

## Tech Stack

- **Runtime**: Node.js 20, TypeScript 5.x
- **Backend**: NestJS 10, Prisma 5
- **Frontend**: Next.js 14, React 18, TailwindCSS
- **Build**: pnpm 8, Turborepo
- **Database**: PostgreSQL 15, Redis 7
- **Infrastructure**: Docker, HashiCorp Vault, Elasticsearch, MinIO

See `docs/BLUEPRINT.md` for the full technical specification.
