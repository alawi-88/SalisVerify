# Salis Platform — Comprehensive Documentation

> **Version:** 0.1.0
> **Last Updated:** March 2026
> **Repository:** `salis-platform` monorepo

---

## Table of Contents

1. [Platform Overview](#1-platform-overview)
2. [Architecture](#2-architecture)
3. [Repository Structure](#3-repository-structure)
4. [Technology Stack](#4-technology-stack)
5. [Getting Started](#5-getting-started)
6. [Backend Services](#6-backend-services)
7. [Frontend Applications](#7-frontend-applications)
8. [Shared Packages](#8-shared-packages)
9. [Database Schema](#9-database-schema)
10. [API Reference](#10-api-reference)
11. [Infrastructure & Deployment](#11-infrastructure--deployment)
12. [Security](#12-security)
13. [Testing](#13-testing)
14. [Environment Variables](#14-environment-variables)
15. [Common Pitfalls & Troubleshooting](#15-common-pitfalls--troubleshooting)

---

## 1. Platform Overview

Salis is an **identity verification orchestration SaaS platform** built for businesses that need to verify customers, partners, and entities through multiple data providers. It enables companies to design custom verification workflows, collect applicant data through embeddable forms, execute provider checks (credit bureaus, AML screening, document verification, business registries), apply decision rules, and manage the entire verification lifecycle.

### Core Capabilities

- **Multi-Tenant Architecture** — Schema-per-tenant PostgreSQL isolation with automatic provisioning
- **Workflow Builder** — Visual workflow designer with multi-step verification pipelines (V1 and V2 execution engines)
- **Form Flow Builder** — Multi-section forms with pipeline-based enrichment and chaining
- **Custom Form Builder** — Drag-and-drop forms bound to workflow input fields
- **BYOK (Bring Your Own Keys)** — AES-256-GCM envelope encryption with HashiCorp Vault for tenant provider credentials
- **Webhook System** — Event-driven notifications with HMAC-SHA256 signing and automatic retry
- **Manual Review** — Case management, decision override, verification notes, and audit trail
- **Provider Catalog** — Platform-managed provider catalog with admin configuration
- **Embeddable SDK** — JavaScript SDK for embedding verification flows in external applications
- **API Key Management** — SHA-256 hashed keys with prefix lookup, permissions, and rate limits
- **Decision Engine** — Rule-based evaluation with risk scoring (V1: external, V2: inline)
- **Admin Dashboard** — Platform-wide tenant management, provider configuration, secrets, audit logs, and statistics

### Production URLs

| Service | URL | Hosting |
|---------|-----|---------|
| Marketing / Registration | `salisverify.com` | Vercel |
| Customer Dashboard | `{tenant-slug}.salisverify.com` | Vercel |
| Admin Dashboard | `admin.salisverify.com` | Vercel |
| API Gateway | `api.salisverify.com` | Cloudflare Worker → Railway |

---

## 2. Architecture

### Service Topology

```
                    ┌────────────────────────────┐
                    │       Cloudflare DNS        │
                    │   *.salisverify.com (CNAME) │
                    └──────────┬─────────────────┘
                               │
              ┌────────────────┼────────────────┐
              │                │                │
     ┌────────▼───────┐ ┌─────▼──────┐ ┌───────▼────────┐
     │ Customer Dash  │ │ Admin Dash │ │ API Gateway    │
     │ (Vercel)       │ │ (Vercel)   │ │ (Railway)      │
     │ Port 3001      │ │ Port 3010  │ │ Port 3000      │
     └────────┬───────┘ └─────┬──────┘ └───────┬────────┘
              │                │                │
              └────────────────┼────────────────┘
                               │ HTTP Proxy (via middleware)
              ┌────────────────┼────────────────────────────┐
              │                │                            │
    ┌─────────▼──────┐ ┌──────▼───────┐ ┌──────────────────▼──┐
    │ Identity Svc   │ │ Workflow Svc │ │ Orchestrator Engine │
    │ Port 3005      │ │ Port 3002    │ │ Port 3003           │
    └────────────────┘ └──────────────┘ └─────────┬───────────┘
                                                  │
              ┌───────────────────────────────────┼──────────┐
              │                                   │          │
    ┌─────────▼──────┐ ┌─────────────────┐ ┌─────▼────────┐ │
    │ Decision Engine│ │ Form Flow Svc   │ │ Provider GW  │ │
    │ Port 3004      │ │ Port 3006       │ │ Port 3011    │ │
    └────────────────┘ └─────────────────┘ └──────────────┘ │
                                                            │
    ┌───────────────┐                                       │
    │ Mock Providers│◄──────────────────────────────────────┘
    │ Port 3020     │
    └───────────────┘
```

### Multi-Tenancy Model

Salis uses **schema-per-tenant** isolation in PostgreSQL:

- Each tenant gets a dedicated schema: `tenant_{uuid_with_underscores}`
- The `public` schema holds shared platform data (tenants, provider catalog, admin users, slug registries)
- Tenant context is set via `SET search_path` before every query using `withTenantContext(tenantId, callback)`
- The `x-tenant-id` header flows from frontend → API Gateway → downstream services
- Race conditions between concurrent requests are handled by `withTenantContextRetry()` wrapper

### Request Flow

```
1. Frontend sends request with headers:
   - Authorization: Bearer <jwt>
   - x-tenant-id: <uuid>
   - x-user-id: <uuid>        (from localStorage)
   - x-user-name: <string>    (from localStorage)

2. API Gateway (port 3000):
   - TenantMiddleware validates x-tenant-id exists in DB
   - Proxy middleware forwards to downstream service
   - Global prefix: /api/v1

3. Downstream service:
   - Reads x-tenant-id header
   - Calls withTenantContext(tenantId, () => { ... })
   - All DB queries scoped to tenant schema
```

### Verification Execution Flow

**V1 (External Decision Engine):**
```
Orchestrator → Provider Gateway (execute checks) → Decision Engine (evaluate rules) → Final Decision
```

**V2 (Inline Rule Evaluation):**
```
Orchestrator → For each step:
  → Provider Gateway (execute check)
  → Evaluate step rules inline
  → If deny/review → stop early
→ Evaluate final rules → Apply defaultDecision if no rules match
```

### BYOK Encryption Flow

```
1. Tenant uploads provider credentials
2. Provider Gateway generates random DEK (Data Encryption Key)
3. DEK encrypts credentials using AES-256-GCM
4. Tenant's KEK (Key Encryption Key) from Vault encrypts the DEK
5. Stored in DB: encrypted_credentials + encrypted_dek + iv + auth_tag
6. Vault path: secret/data/tenants/{tenantId}/kek

Decryption reverses: Vault KEK → decrypt DEK → decrypt credentials
```

---

## 3. Repository Structure

```
salis-platform/
├── apps/
│   ├── api-gateway/           # NestJS API Gateway (port 3000)
│   ├── customer-dashboard/    # Next.js 14 tenant dashboard (port 3001)
│   ├── admin-dashboard/       # Next.js 14 admin dashboard (port 3010)
│   └── mock-providers/        # NestJS mock Saudi API providers (port 3020)
├── services/
│   ├── identity-service/      # Auth, tenant management (port 3005)
│   ├── workflow-service/      # Workflow, form, rule CRUD (port 3002)
│   ├── orchestrator-engine/   # Verification execution (port 3003)
│   ├── decision-engine/       # Rule evaluation, risk scoring (port 3004)
│   ├── form-flow-service/     # Form flows, submissions, pipelines (port 3006)
│   └── provider-gateway/      # Provider catalog, BYOK, adapters (port 3011)
├── packages/
│   ├── database/              # Prisma client + multi-tenant context
│   ├── shared/                # Types, constants, health controller
│   └── embed-sdk/             # Embeddable JavaScript SDK
├── scripts/
│   ├── dev.sh                 # 5-phase development startup script
│   ├── seed-demo.sh           # Demo data seeding
│   └── e2e/                   # End-to-end test scripts
├── infrastructure/
│   └── docker/
│       └── init-db.sql        # Database schema initialization (741 lines)
├── docker-compose.yml         # 6 infrastructure services
├── package.json               # Root workspace config
├── turbo.json                 # Turborepo build pipeline
└── .env.example               # Environment variable template
```

---

## 4. Technology Stack

| Category | Technology | Version | Purpose |
|----------|-----------|---------|---------|
| Runtime | Node.js | >=20.0.0 | JavaScript runtime |
| Package Manager | pnpm | 8.12.0 | Workspace package management |
| Build System | Turborepo | 1.11.x | Monorepo build orchestration |
| Language | TypeScript | 5.3.x | Type-safe JavaScript |
| Backend Framework | NestJS | 10.x | Service framework (8 services) |
| Frontend Framework | Next.js | 14.x | React SSR framework (2 apps) |
| UI Library | React | 18.x | Component library |
| CSS Framework | Tailwind CSS | 3.x | Utility-first styling |
| Database | PostgreSQL | 16 (Alpine) | Primary data store |
| ORM | Prisma | 5.x | Database access (schema-per-tenant) |
| Cache | Redis | 7 (Alpine) | JWT blacklist, rate limiting, caching |
| Secret Management | HashiCorp Vault | 1.15 | BYOK key encryption keys |
| Search | Elasticsearch | 8.11 | Audit log search (future) |
| Object Storage | MinIO | latest | Document storage (S3-compatible) |
| Email | MailHog | latest | Development email capture |
| Containerization | Docker Compose | 3.8 | Local infrastructure |
| Backend Hosting | Railway | — | 8 backend services + Redis + Vault |
| Frontend Hosting | Vercel | — | 2 Next.js dashboards |
| Database Hosting | Neon | — | Managed PostgreSQL (production) |
| DNS/CDN | Cloudflare | — | DNS, wildcard CNAME, API proxy Worker |

---

## 5. Getting Started

### Prerequisites

- Node.js >= 20.0.0
- pnpm >= 8.0.0 (`npm install -g pnpm@8.12.0`)
- Docker Desktop (for PostgreSQL, Redis, Vault, etc.)

### Installation

```bash
# Clone the repository
git clone <repo-url> salis-platform
cd salis-platform

# Install dependencies
pnpm install

# Copy environment template
cp .env.example .env
# Edit .env with your values
```

### Start Infrastructure

```bash
# Start Docker containers (PostgreSQL, Redis, Vault, Elasticsearch, MinIO, MailHog)
docker-compose up -d

# Verify containers are running
docker ps
```

Infrastructure services:

| Service | Port | Container Name |
|---------|------|---------------|
| PostgreSQL 16 | 5432 | salis-postgres |
| Redis 7 | 6379 | salis-redis |
| HashiCorp Vault | 8200 | salis-vault |
| Elasticsearch | 9200 | salis-elasticsearch |
| MinIO (S3) | 9000/9001 | salis-minio |
| MailHog (Email) | 1025/8025 | salis-mailhog |

Default database credentials: `salis` / `salis_dev_password` / `salis_dev`

### Database Initialization

The `init-db.sql` script runs automatically on first `docker-compose up`. It creates:
- PostgreSQL extensions (`uuid-ossp`, `pgcrypto`)
- All public schema tables
- The `create_tenant_schema()` function
- Provider catalog seed data (10 providers)

For demo data: `./scripts/seed-demo.sh`

### Start All Services

```bash
# Full restart with cache clearing (recommended)
pnpm dev

# Quick restart without clearing caches
./scripts/dev.sh --no-cache
```

The `dev.sh` startup script runs 5 phases:
1. **Phase 0:** Clear `.next` and `dist` caches
2. **Phase 1:** Verify Docker infrastructure is running
3. **Phase 2:** Wait for PostgreSQL readiness
4. **Phase 3:** Kill existing processes on ports 3000-3020
5. **Phase 4:** Start all 10 services sequentially
6. **Phase 5:** Verify all services are listening

### Service Ports

| Service | Port | URL |
|---------|------|-----|
| API Gateway | 3000 | http://localhost:3000/api/v1 |
| Customer Dashboard | 3001 | http://localhost:3001 |
| Workflow Service | 3002 | http://localhost:3002 |
| Orchestrator Engine | 3003 | http://localhost:3003 |
| Decision Engine | 3004 | http://localhost:3004 |
| Identity Service | 3005 | http://localhost:3005 |
| Form Flow Service | 3006 | http://localhost:3006 |
| Admin Dashboard | 3010 | http://localhost:3010 |
| Provider Gateway | 3011 | http://localhost:3011 |
| Mock Providers | 3020 | http://localhost:3020 |

### Building

```bash
# Build all packages and services
pnpm build

# Build individual service (NestJS)
cd services/workflow-service
node ../../node_modules/typescript/bin/tsc --project tsconfig.json
```

> **Note:** Use `node /path/to/tsc` instead of `npx tsc` — npx may download incompatible versions.

### Stopping

```bash
pkill -f 'nest start|next dev'
```

---

## 6. Backend Services

### 6.1 API Gateway

**Port:** 3000 | **Path:** `apps/api-gateway/` | **Global Prefix:** `/api/v1`

The API Gateway is the single entry point for all client requests. It handles CORS, rate limiting, security headers, tenant validation, and proxies requests to downstream services.

**Key Features:**
- Proxy middleware routes requests to 5 downstream services
- Tenant validation via `TenantMiddleware` (checks `x-tenant-id` against DB)
- Global rate limiting: 100 requests/60 seconds (ThrottlerModule)
- Login rate limiting: 5 attempts/15 minutes per IP+tenant
- Helmet security headers (stricter in production)
- CORS with wildcard pattern support for production origins
- Global prefix: `/api/v1`
- `ValidationPipe` with whitelist and transform
- `GlobalExceptionFilter` for consistent error responses
- `CorrelationIdInterceptor` for request tracing
- `ResponseTransformInterceptor` for response wrapping

**Direct Controllers (not proxied):**

| Controller | Endpoints | Purpose |
|-----------|-----------|---------|
| HealthController | `GET /health` | Health check |
| VerifyController | `POST /verify` | Execute verification with API key auth |
| WorkflowVerifyController | `POST /workflows/:slug/verify` | Execute verification by workflow slug |
| WorkflowTestController | `POST /workflows/test` | Test workflow execution |
| ApiKeysController | CRUD `/api-keys` | Manage tenant API keys |
| ApplyController | `GET /apply/:slug/*` | Serve public application forms |
| FormController | `GET /f/:slug` | Serve public custom forms |

**Proxy Routes:**

| Path Pattern | Target Service | Notes |
|-------------|---------------|-------|
| `/workflows/*` | Workflow Service (3002) | CRUD only; verify handled by controller |
| `/rules/*`, `/fields/*` | Workflow Service (3002) | Decision rules, form fields |
| `/forms/*` | Workflow Service (3002) | Custom form CRUD |
| `/verifications/*` | Orchestrator (3003) | Verification list/detail |
| `/orchestrator/*` | Orchestrator (3003) | Execute, webhooks |
| `/providers/*` | Provider Gateway (3011) | Provider catalog |
| `/tenant/providers/*` | Provider Gateway (3011) | Tenant provider configs |
| `/admin/*` | Provider Gateway (3011) | Admin: tenants, secrets, audit, stats, auth |
| `/auth/*` | Identity Service (3005) | Login, register, refresh, logout |
| `/tenants/*` | Workflow Service (3002) | Tenant lookup (public) |
| `/form-flows/*` | Form Flow Service (3006) | Form flows, submissions |

**Key Files:**
- `src/main.ts` — CORS, Helmet, rate limiting, global prefix
- `src/app.module.ts` — Proxy route mappings, middleware configuration
- `src/middleware/proxy.middleware.ts` — HTTP proxy to downstream services
- `src/middleware/tenant.middleware.ts` — Tenant ID validation
- `src/guards/api-key.guard.ts` — API key authentication for public endpoints

---

### 6.2 Identity Service

**Port:** 3005 | **Path:** `services/identity-service/`

Handles authentication, tenant registration, user management, and domain provisioning.

**Endpoints (proxied via `/auth/*`):**

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/auth/login` | Public | Tenant user login (rate limited: 5/15min) |
| POST | `/auth/register` | Public | Register new tenant + create schema |
| POST | `/auth/refresh` | Bearer | Refresh JWT token |
| POST | `/auth/logout` | Bearer | Logout (blacklist token in Redis) |
| GET | `/auth/me` | Bearer | Get current user profile |

**Key Features:**
- JWT authentication with refresh tokens
- Token blacklisting via Redis (logout invalidation)
- Tenant schema creation on registration (`create_tenant_schema()`)
- `DomainProvisioningService` — adds `{slug}.salisverify.com` to Vercel on registration
- Password hashing with bcrypt

**Key Files:**
- `src/controllers/auth.controller.ts` — Auth endpoints
- `src/services/domain-provisioning.service.ts` — Vercel domain auto-provisioning

---

### 6.3 Workflow Service

**Port:** 3002 | **Path:** `services/workflow-service/`

Manages workflows, custom forms, decision rules, form fields, and tenant lookup.

**Workflow Endpoints (proxied via `/workflows/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/workflows` | List all workflows |
| POST | `/workflows` | Create new workflow |
| GET | `/workflows/default` | Get default workflow |
| GET | `/workflows/public/by-slug/:slug` | Public: get workflow by slug |
| GET | `/workflows/:id` | Get workflow by ID |
| PUT | `/workflows/:id` | Update workflow |
| PATCH | `/workflows/:id` | Partial update workflow |
| DELETE | `/workflows/:id` | Soft delete workflow |
| POST | `/workflows/:id/activate` | Activate workflow |
| POST | `/workflows/:id/archive` | Archive workflow |

**Form Endpoints (proxied via `/forms/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/forms` | List all forms |
| POST | `/forms` | Create new form |
| GET | `/forms/by-slug/:slug` | Get form by slug |
| GET | `/forms/public/by-slug/:slug` | Public: get form by slug |
| POST | `/forms/available-fields` | Get available input fields for binding |
| GET | `/forms/:id` | Get form by ID |
| PUT | `/forms/:id` | Update form |
| DELETE | `/forms/:id` | Delete form |
| POST | `/forms/:id/publish` | Publish form |
| POST | `/forms/:id/unpublish` | Unpublish form |
| POST | `/forms/:id/archive` | Archive form |
| POST | `/forms/:id/duplicate` | Duplicate form |

**Rule Endpoints (proxied via `/rules/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/rules` | List decision rules (optional `?workflowId=`) |
| POST | `/rules` | Create decision rule |
| GET | `/rules/:id` | Get rule by ID |
| PUT | `/rules/:id` | Update rule |
| DELETE | `/rules/:id` | Delete rule |

**Field Endpoints (proxied via `/fields/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/fields` | Get available provider fields |
| GET | `/fields/by-check-type` | Get fields grouped by check type |

**Tenant Endpoints (proxied via `/tenants/*`):**

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/tenants/by-slug/:slug` | Public | Look up tenant by URL slug |
| GET | `/tenants/:id/exists` | Public | Check if tenant exists |

**Key Files:**
- `src/controllers/workflows.controller.ts` — Workflow CRUD + slug management
- `src/controllers/forms.controller.ts` — Custom form builder CRUD
- `src/controllers/rules.controller.ts` — Decision rule CRUD
- `src/controllers/fields.controller.ts` — Provider field definitions
- `src/controllers/tenant.controller.ts` — Tenant lookup

---

### 6.4 Orchestrator Engine

**Port:** 3003 | **Path:** `services/orchestrator-engine/`

Executes verification workflows, manages verification lifecycle, webhooks, and manual review.

**Orchestrator Endpoints (proxied via `/orchestrator/*`):**

| Method | Path | Description |
|--------|------|-------------|
| POST | `/orchestrator/execute` | Execute V1 workflow |
| POST | `/orchestrator/execute-v2` | Execute V2 workflow (inline rules) |
| POST | `/orchestrator/execute-by-slug` | Execute workflow by endpoint slug |
| POST | `/orchestrator/test` | Test workflow execution (dry run) |

**Verification Endpoints (proxied via `/verifications/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/verifications` | List verifications (paginated) |
| GET | `/verifications/:id` | Get verification detail with checks |
| POST | `/verifications/:id/override` | Override verification decision |
| GET | `/verifications/:id/notes` | List verification notes |
| POST | `/verifications/:id/notes` | Add note to verification |

**Webhook Endpoints (proxied via `/orchestrator/webhooks/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/orchestrator/webhooks` | List webhook endpoints |
| POST | `/orchestrator/webhooks` | Create webhook endpoint |
| GET | `/orchestrator/webhooks/events/list` | List available event types |
| GET | `/orchestrator/webhooks/:id` | Get webhook detail |
| PUT | `/orchestrator/webhooks/:id` | Update webhook endpoint |
| DELETE | `/orchestrator/webhooks/:id` | Delete webhook endpoint |
| POST | `/orchestrator/webhooks/:id/rotate-secret` | Rotate webhook secret |
| POST | `/orchestrator/webhooks/:id/test` | Send test webhook delivery |
| GET | `/orchestrator/webhooks/:id/deliveries` | List webhook deliveries |

**Key Features:**
- V1 execution: calls Provider Gateway for each step, then Decision Engine for rule evaluation
- V2 execution: evaluates rules inline per step with early termination
- `defaultDecision` setting: when no rules match, applies the workflow's default (usually `review`)
- Webhook delivery with HMAC-SHA256 signing (`X-Salis-Signature-256` header)
- Automatic webhook retry scheduler (every 30 seconds, exponential backoff)
- Manual review: decision override with audit trail (original_decision, overridden_by, override_reason)
- Verification notes for reviewer comments
- Lazy migration: `ensureTablesExist(tenantId)` creates webhook/notes tables on first use

**Key Files:**
- `src/controllers/orchestrator.controller.ts` — Execution and verification endpoints
- `src/controllers/webhook.controller.ts` — Webhook management
- `src/services/executor.service.ts` — V1/V2 execution logic
- `src/services/webhook.service.ts` — Webhook delivery and retry

---

### 6.5 Decision Engine

**Port:** 3004 | **Path:** `services/decision-engine/`

Evaluates decision rules against verification data and calculates risk scores. Used by V1 workflows (V2 evaluates rules inline in the orchestrator).

**Endpoints:**

| Method | Path | Description |
|--------|------|-------------|
| POST | `/decisions/evaluate` | Evaluate rules against verification data |
| POST | `/decisions/test-rule` | Test a rule against sample data (for UI preview) |
| GET | `/health` | Health check |

**Key Features:**
- Rule conditions: field path, operator (equals, greater_than, less_than, contains, etc.), value
- Rule actions: approve, deny, review, escalate
- Risk score calculation based on rule priorities and matches
- Returns: `{ decision, reasons, riskScore, matchedRules }`

---

### 6.6 Form Flow Service

**Port:** 3006 | **Path:** `services/form-flow-service/`

Manages multi-section form flows with pipeline-based enrichment, decision rules, and submission lifecycle.

**Form Flow Endpoints (proxied via `/form-flows/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/form-flows` | List form flows |
| POST | `/form-flows` | Create form flow |
| GET | `/form-flows/public/by-slug/:slug` | Public: get form flow by slug |
| GET | `/form-flows/:id` | Get form flow by ID |
| PUT | `/form-flows/:id` | Update form flow |
| DELETE | `/form-flows/:id` | Delete form flow |
| POST | `/form-flows/:id/publish` | Publish form flow |
| POST | `/form-flows/:id/unpublish` | Unpublish form flow |
| POST | `/form-flows/:id/duplicate` | Duplicate form flow |

**Submission Endpoints:**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/form-flows/submissions/all` | List all submissions (paginated, with filters) |
| GET | `/form-flows/:id/submissions` | List submissions for a form flow |
| POST | `/form-flows/:id/submissions` | Start new submission |
| GET | `/form-flows/submissions/:submissionId` | Get submission detail |
| GET | `/form-flows/submissions/:submissionId/details` | Get full submission details |
| POST | `/form-flows/submissions/:submissionId/sections/:sectionId` | Submit section data |

**Public Executor Endpoints (no auth):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/form-flows/public/:slug` | Get form flow by slug |
| POST | `/form-flows/public/:slug/start` | Start submission by slug |

**Key Features:**
- Multi-section forms with progress tracking (`section_states`, `current_section_id`)
- Pipeline execution per section: calls Provider Gateway for enrichment data
- Pipeline chaining: enrichment outputs feed into subsequent enrichments via dot-notation paths (e.g., `wathiq.data.contactInfo.mobileNo`)
- Array indexing support: `cr_ubos.data.ubos[0].nameEn`
- Section `onComplete` callbacks: can be null (auto-execute all pipelines sequentially)
- Decision rule evaluation per section
- `defaultDecision` setting: when no rules match, uses form flow's setting (defaults to `review`)
- `_pipelineAudit` stored in `collectedData` for audit trail
- Maximum 10 chained enrichments per pipeline

**Key Files:**
- `src/controllers/form-flow.controller.ts` — Form flow CRUD
- `src/controllers/executor.controller.ts` — Section submission + pipeline execution
- `src/services/pipeline-executor.service.ts` — Enrichment chaining logic

---

### 6.7 Provider Gateway

**Port:** 3011 | **Path:** `services/provider-gateway/`

Manages the provider catalog, tenant provider configurations, BYOK encryption, adapter factory, and admin features.

**Provider Catalog Endpoints (proxied via `/providers/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/providers` | List all providers in catalog |
| GET | `/providers/:id` | Get provider detail |
| GET | `/providers/:id/check-types` | Get provider check types |

**Tenant Provider Endpoints (proxied via `/tenant/providers/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/tenant/providers` | List tenant's configured providers |
| POST | `/tenant/providers` | Configure a provider for tenant |
| PUT | `/tenant/providers/:id` | Update provider config |
| DELETE | `/tenant/providers/:id` | Remove provider config |
| POST | `/tenant/providers/:id/test` | Test provider connection |

**Internal Endpoints (service-to-service):**

| Method | Path | Description |
|--------|------|-------------|
| POST | `/internal/execute` | Execute a provider check (called by Orchestrator) |
| POST | `/internal/execute-batch` | Execute multiple checks in parallel |

**Admin Auth Endpoints (proxied via `/admin/auth/*`):**

| Method | Path | Description |
|--------|------|-------------|
| POST | `/admin/auth/login` | Admin login |
| POST | `/admin/auth/register` | Create admin user |
| GET | `/admin/auth/me` | Get admin profile |

**Admin Tenant Endpoints (proxied via `/admin/tenants/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/tenants` | List all tenants |
| GET | `/admin/tenants/:id` | Get tenant detail |
| PUT | `/admin/tenants/:id` | Update tenant |
| POST | `/admin/tenants/:id/suspend` | Suspend tenant |
| POST | `/admin/tenants/:id/activate` | Activate tenant |

**Admin Secrets Endpoints (proxied via `/admin/secrets/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/secrets` | List platform secrets |
| POST | `/admin/secrets` | Create platform secret |
| PUT | `/admin/secrets/:id` | Update platform secret |
| DELETE | `/admin/secrets/:id` | Delete platform secret |
| GET | `/admin/secrets/:id/audit` | Get secret audit log |

**Admin Stats Endpoints (proxied via `/admin/stats/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/stats/overview` | Platform-wide statistics |
| GET | `/admin/stats/providers` | Provider usage statistics |
| GET | `/admin/stats/tenants` | Tenant statistics |

**Admin Audit Endpoints (proxied via `/admin/audit/*`):**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/audit` | List audit log entries |
| GET | `/admin/audit/:id` | Get audit entry detail |

**Key Features:**
- `AdapterFactory` creates provider-specific adapters at runtime
- `ConfigurableAdapter` uses `api_config` from provider catalog for dynamic HTTP calls
- `VaultCredentialService` for BYOK key management (AES-256-GCM envelope encryption)
- `buildProviderConfig()` populates `inputFieldsByCheckType` from DB `input_fields`
- `testConnection()` uses placeholder values from `inputFieldsByCheckType`
- Platform secrets: encrypted storage for API keys (Groq, Anthropic, etc.)
- Full audit trail for secret operations

**Key Files:**
- `src/controllers/providers.controller.ts` — Provider catalog
- `src/controllers/tenant-providers.controller.ts` — Tenant provider configuration
- `src/controllers/internal.controller.ts` — Service-to-service execution
- `src/services/adapter-factory.ts` — Dynamic provider adapter creation
- `src/services/vault-credential.service.ts` — BYOK encryption/decryption

---

### 6.8 Mock Providers

**Port:** 3020 | **Path:** `apps/mock-providers/`

Mock implementations of Saudi Arabian verification APIs for development and testing.

**Mock Endpoints:**

| Provider | Path | Description |
|----------|------|-------------|
| Wathiq | `GET /wathiq/info/:crNumber` | CR basic info |
| Wathiq | `GET /wathiq/fullinfo/:crNumber` | CR full details |
| Wathiq | `GET /wathiq/status/:crNumber` | CR status check |
| Wathiq | `GET /wathiq/owners/:crNumber` | CR owners/UBOs |
| Wathiq | `GET /wathiq/managers/:crNumber` | CR managers |
| Saudi CR | `GET /saudi-cr/verify/:crNumber` | Commercial Registry verification |
| Saudi CR | `GET /saudi-cr/ubos/:crNumber` | UBO (Ultimate Beneficial Owners) lookup |
| Saudi Credit | `POST /saudi-credit/report` | Credit bureau report (NID in body) |
| Saudi Phone | `GET /saudi-phone/verify` | Phone validation + NID ownership match |
| Saudi Screening | `POST /saudi-screening/check` | AML/PEP/sanctions screening (NID in body) |
| Veriphone | `GET /veriphone/v2/verify` | Phone number verification |

All mock providers support API key validation (`x-api-key`, `authorization`, `apiKey` headers) and simulate network latency (200-500ms).

**CR Number Test Patterns:**

| CR Pattern | Expected Outcome |
|------------|-----------------|
| `0000****` | Not Found (404) |
| `9999****` | Expired CR |
| `8888****` | Cancelled CR |
| `7777****` | Under Review |
| Others | Active |

**KYB Lending E2E Test Data:**

| CR Number | NID | Expected Decision |
|-----------|-----|-------------------|
| 7010000001 | 1000000001 | APPROVE (happy path) |
| 9999000002 | 1000000002 | DENY (expired CR) |
| 7010000005 | 1000000005 | DENY (low credit score) |
| 7010000006 | 1000000006 | DENY (sanctions match) |
| 7010000007 | 1000000007 | REVIEW (PEP hit) |

**Specific CR Numbers:**

| CR Number | Expected Outcome |
|-----------|-----------------|
| 1010000001 | Active, valid (Riyadh) |
| 1010000002 | Expired CR |
| 1010000003 | Suspended CR |
| 1010000004 | Multiple UBOs (complex ownership) |
| 2050000001 | Active (Jeddah) |

| NID | Expected Outcome |
|-----|-----------------|
| 1000000001 | Valid, no issues |
| 1000000002 | Expired ID |
| 1000000003 | Deceased |
| 1000000004 | PEP match |
| 1000000005 | Watchlist match |

**Key Files:**
- `src/data/saudi-cr.ts` — CR test data (keyed by CR number)
- `src/data/saudi-nid.ts` — NID test data (keyed by national ID)
- `src/routes/` — Express route handlers for each mock API

---

## 7. Frontend Applications

### 7.1 Customer Dashboard

**Port:** 3001 | **Path:** `apps/customer-dashboard/` | **Framework:** Next.js 14 (App Router)

The tenant-facing dashboard where customers manage their verification operations.

**Pages:**

| Route | Description |
|-------|-------------|
| `/` | Dashboard home — verification stats, recent activity |
| `/login` | Tenant user login |
| `/register` | New tenant registration |
| `/forgot-password` | Password recovery initiation |
| `/reset-password` | Password reset with token |
| `/verifications` | Verification list (paginated, filterable by status) |
| `/verifications/[id]` | Verification detail — checks, timeline, notes, override |
| `/workflows` | Workflow list with status badges |
| `/workflows/new` | Create new workflow |
| `/workflows/[id]` | Workflow builder — steps, providers, rules |
| `/forms` | Custom form list |
| `/forms/new` | Custom form builder |
| `/forms/[id]` | Edit custom form |
| `/form-flows` | Form flow list |
| `/form-flows/new` | Create form flow |
| `/form-flows/[id]` | Form flow builder — sections, pipelines, rules |
| `/forms/submissions` | List form submissions across all forms |
| `/forms/submissions/[id]` | View detailed form submission |
| `/form-flows/submissions` | All form flow submissions |
| `/form-flows/submissions/[id]` | Submission detail — collected data, pipeline audit |
| `/form-flows/[id]/embed` | Embed code generator for form flow |
| `/verifications/review` | Manual review queue for pending verifications |
| `/providers` | Configured provider list (BYOK credentials) |
| `/webhooks` | Webhook endpoints management, delivery logs, secret rotation |
| `/api-keys` | API key management (create, revoke, list) |
| `/api-docs` | Interactive API documentation |
| `/settings` | Platform config — API base URL, workflow endpoints, code snippets |
| `/apply/[slug]` | Public application form (unauthenticated, no sidebar) |
| `/f/[slug]` | Public form flow submission (unauthenticated, no sidebar) |

**Key Features:**
- Tenant resolution via subdomain (`{slug}.salisverify.com`)
- `middleware.ts` handles auth redirect and tenant context
- API client (`src/lib/api.ts`) injects `x-tenant-id`, `Authorization`, `x-user-id`, `x-user-name` headers
- React Query for data fetching with caching
- Sidebar navigation with section grouping

**Auth Flow:**
1. User visits `{slug}.salisverify.com`
2. Middleware checks for JWT in cookies/localStorage
3. If not authenticated → redirect to `/login`
4. Login calls `/auth/login` → stores JWT + user info in localStorage
5. API client interceptor adds headers to every request

---

### 7.2 Admin Dashboard

**Port:** 3010 | **Path:** `apps/admin-dashboard/` | **Framework:** Next.js 14 (App Router)

The platform admin dashboard for Salis internal operations.

**Pages:**

| Route | Description |
|-------|-------------|
| `/` | Admin home — platform stats overview |
| `/login` | Admin login |
| `/tenants` | All tenants list with status |
| `/tenants/[id]` | Tenant detail — settings, usage, suspend/activate |
| `/providers` | Provider catalog management |
| `/providers/new` | Register new provider in catalog |
| `/providers/[code]` | Edit provider — check types, credentials schema, API config, rule fields |
| `/secrets` | Platform secrets management (encrypted API keys) |
| `/secrets/[id]` | Secret detail + audit log |
| `/audit` | Platform audit log |
| `/stats` | Platform-wide statistics |
| `/settings` | Admin settings |

**Key Features:**
- Separate admin auth flow (`/admin/auth/login`)
- Admin users stored in `public.admin_users` table
- Role-based access: `super_admin`, `platform_admin`, `support_engineer`, `billing_admin`, `security_auditor`
- Tenant management: view, suspend, activate tenants
- Provider catalog: manage available providers and check types
- Platform secrets: encrypted storage with full audit trail

---

### 7.3 Embed SDK

**Package:** `packages/embed-sdk/` | **Export:** `SalisApply`

JavaScript SDK for embedding Salis verification flows in external applications.

**Usage:**

```html
<script src="https://cdn.salisverify.com/embed.js"></script>
<script>
  const salis = new SalisApply({
    slug: 'kyb-saudi',
    baseUrl: 'https://api.salisverify.com',
    tenantId: '00000000-0000-0000-0000-000000000001',
    onComplete: (result) => {
      console.log('Verification complete:', result);
      // result: { verificationId, status, decision }
    },
    onError: (error) => {
      console.error('Verification error:', error);
    },
    onClose: () => {
      console.log('Modal closed');
    }
  });

  salis.open(); // Opens modal overlay
</script>
```

**Options:**

| Option | Type | Required | Description |
|--------|------|----------|-------------|
| `slug` | string | Yes | Workflow endpoint slug |
| `baseUrl` | string | Yes | API gateway URL |
| `tenantId` | string | Yes | Tenant UUID |
| `onComplete` | function | No | Callback on successful completion |
| `onError` | function | No | Callback on error |
| `onClose` | function | No | Callback when modal is closed |
| `theme` | object | No | Custom styling options |

**CompletionResult Type:**

```typescript
interface CompletionResult {
  verificationId: string;
  status: 'completed' | 'pending' | 'failed';
  decision: 'approved' | 'denied' | 'review';
}
```

---

## 8. Shared Packages

### 8.1 @salis/database

**Path:** `packages/database/`

Prisma client wrapper with multi-tenant context management.

**Key Exports:**

```typescript
import { prisma, withTenantContext, withTenantContextRetry } from '@salis/database';
```

- `prisma` — Prisma client instance (singleton)
- `withTenantContext(tenantId, callback)` — Sets `search_path` to tenant schema before executing callback
- `withTenantContextRetry(tenantId, callback, maxRetries?)` — Same as above with retry logic for race conditions

**Implementation:**

```typescript
// Sets PostgreSQL search_path to tenant's schema
async function withTenantContext<T>(tenantId: string, callback: () => Promise<T>): Promise<T> {
  const schemaName = `tenant_${tenantId.replace(/-/g, '_')}`;
  tenantContextDepth++;
  currentTenantId = tenantId;
  try {
    await prisma.$executeRawUnsafe(`SET search_path TO "${schemaName}", public`);
    return await callback();
  } finally {
    tenantContextDepth--;
    if (tenantContextDepth === 0) {
      await prisma.$executeRawUnsafe(`SET search_path TO public`);
      currentTenantId = null;
    }
  }
}
```

**Important Notes:**
- Module-level `tenantContextDepth` and `currentTenantId` are shared across async contexts — background tasks (webhook retry scheduler) can race with API requests
- Use `withTenantContextRetry()` for background tasks to handle race conditions
- For operations after DDL (e.g., `ensureTablesExist`), use `prisma.$transaction()` to pin a connection after `SET search_path`

---

### 8.2 @salis/shared

**Path:** `packages/shared/`

Shared types, constants, utilities, and NestJS helpers used across services.

**Key Exports:**
- `HealthController` — Standard NestJS health check controller (reused by all services)
- TypeScript interfaces and enums for verification statuses, decisions, workflow definitions
- Utility functions shared across services
- Constants for event types, status values, etc.

---

### 8.3 @salis/embed-sdk

**Path:** `packages/embed-sdk/`

See [Section 7.3](#73-embed-sdk) for full details. Exports the `SalisApply` class for embedding verification flows.

---

## 9. Database Schema

### 9.1 Overview

- **Engine:** PostgreSQL 16 (Alpine)
- **Extensions:** `uuid-ossp` (UUID generation), `pgcrypto` (cryptographic functions)
- **Isolation:** Schema-per-tenant (`tenant_{uuid_with_underscores}`)
- **Initialization:** `infrastructure/docker/init-db.sql` (741 lines)
- **Schema creation:** `create_tenant_schema(tenant_id, tenant_slug)` PL/pgSQL function

### 9.2 Public Schema Tables

#### `public.tenants`
Core registry of all customer tenants.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| slug | VARCHAR(63) UNIQUE | URL-safe identifier (e.g., `lean-node`) |
| name | VARCHAR(255) | Company name |
| status | VARCHAR(20) | `active`, `suspended`, `trial`, `churned` |
| plan | VARCHAR(50) | `starter`, `professional`, `enterprise` |
| settings | JSONB | Tenant configuration |
| created_at | TIMESTAMPTZ | Creation timestamp |
| updated_at | TIMESTAMPTZ | Last update |
| deleted_at | TIMESTAMPTZ | Soft delete |

#### `public.workflow_slugs`
Global registry of workflow endpoint slugs (ensures uniqueness across all tenants).

| Column | Type | Description |
|--------|------|-------------|
| slug | VARCHAR(255) (PK) | Globally unique endpoint slug |
| tenant_id | TEXT | Owner tenant ID |
| workflow_id | TEXT | Reference to workflow in tenant schema |
| created_at / updated_at | TIMESTAMPTZ | Timestamps |

#### `public.form_slugs`
Global registry of custom form endpoint slugs.

| Column | Type | Description |
|--------|------|-------------|
| slug | VARCHAR(255) (PK) | Globally unique form slug |
| tenant_id | UUID | Owner tenant ID |
| form_id | UUID | Reference to form in tenant schema |
| created_at / updated_at | TIMESTAMPTZ | Timestamps |

#### `public.form_flow_slugs`
Global registry of form flow endpoint slugs.

| Column | Type | Description |
|--------|------|-------------|
| slug | VARCHAR(255) (PK) | Globally unique form flow slug |
| tenant_id | UUID | Owner tenant ID |
| form_flow_id | UUID | Reference to form flow in tenant schema |
| created_at / updated_at | TIMESTAMPTZ | Timestamps |

#### `public.provider_catalog`
Available verification providers (platform-wide).

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| code | VARCHAR(50) UNIQUE | Provider identifier (e.g., `equifax`, `mock_wathiq`) |
| name | VARCHAR(100) | Display name |
| category | VARCHAR(50) | `credit_bureau`, `identity`, `aml`, `fraud`, `business_registry` |
| description | TEXT | Provider description |
| logo_url | VARCHAR(500) | Logo image URL |
| documentation_url | VARCHAR(500) | Documentation link |
| is_active | BOOLEAN | Whether provider is available |
| credential_schema | JSONB | JSON schema for required credentials |
| api_config | JSONB | HTTP endpoint configuration |
| created_at / updated_at | TIMESTAMPTZ | Timestamps |

**Seeded Providers:** equifax, experian, veriff, ofac, transunion, mock_wathiq, phone_numbers, mock_saudi_cr, mock_saudi_credit, mock_saudi_screening

#### `public.provider_check_types`
Operations supported by each provider.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| provider_id | UUID (FK) | References provider_catalog |
| code | VARCHAR(50) | Check type identifier |
| name | VARCHAR(100) | Display name |
| description | TEXT | Check type description |
| input_fields | JSONB | Input field definitions for form generation |
| rule_fields | JSONB | Field definitions for rule builder UI |
| endpoint_config | JSONB | HTTP endpoint configuration |
| sample_response | JSONB | Example response for testing/docs |
| is_active | BOOLEAN | Whether check type is available |
| UNIQUE | (provider_id, code) | One check type per provider |

#### `public.admin_users`
Salis platform administrators.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| email | VARCHAR(255) UNIQUE | Admin email |
| password_hash | VARCHAR(255) | bcrypt hash |
| name | VARCHAR(255) | Admin name |
| role | VARCHAR(50) | `super_admin`, `platform_admin`, `support_engineer`, `billing_admin`, `security_auditor` |
| is_active | BOOLEAN | Account active |
| mfa_enabled | BOOLEAN | MFA status |
| mfa_secret | VARCHAR(255) | TOTP secret |
| last_login_at | TIMESTAMPTZ | Last login |

#### `public.platform_secrets`
Encrypted storage for platform-level API keys.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| key | VARCHAR(100) UNIQUE | Secret identifier |
| encrypted_value | BYTEA | AES-encrypted value |
| iv | BYTEA | Initialization vector |
| auth_tag | BYTEA | GCM authentication tag |
| description | TEXT | Human-readable description |
| category | VARCHAR(50) | `api_key`, `webhook_secret`, etc. |
| created_by / updated_by | UUID (FK) | Admin user references |
| deleted_at | TIMESTAMPTZ | Soft delete |

#### `public.platform_secrets_audit`
Audit trail for all secret operations.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| secret_id | UUID (FK) | References platform_secrets |
| secret_key | VARCHAR(100) | Secret identifier (for history) |
| action | VARCHAR(20) | `created`, `updated`, `deleted`, `accessed` |
| actor_id | UUID (FK) | Admin who performed action |
| actor_type | VARCHAR(20) | Always `admin` |
| ip_address | VARCHAR(45) | Request IP |
| user_agent | TEXT | Browser user agent |
| metadata | JSONB | Additional context |
| created_at | TIMESTAMPTZ | Action timestamp |

#### `public.schema_migrations`
Tracks applied migration files.

| Column | Type | Description |
|--------|------|-------------|
| name | VARCHAR(255) (PK) | Migration filename |
| applied_at | TIMESTAMPTZ | When applied |

### 9.3 Tenant Schema Tables

Created by `create_tenant_schema(tenant_id, tenant_slug)` in schema `tenant_{uuid_with_underscores}`.

#### `{tenant}.users`
Tenant's users (employees who access the dashboard).

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| email | VARCHAR(255) UNIQUE | User email |
| password_hash | VARCHAR(255) | bcrypt hash |
| name | VARCHAR(255) | User name |
| role | VARCHAR(50) | `viewer`, `operator`, `admin` |
| mfa_enabled | BOOLEAN | MFA status |
| last_login_at | TIMESTAMPTZ | Last login |
| deleted_at | TIMESTAMPTZ | Soft delete |

#### `{tenant}.provider_configs`
Tenant's configured providers (BYOK credentials reference).

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| provider_code | VARCHAR(50) | References provider_catalog.code |
| name | VARCHAR(100) | Configuration name |
| environment | VARCHAR(20) | `sandbox`, `production` |
| is_byok | BOOLEAN | Whether tenant uses own credentials |
| vault_path | VARCHAR(500) | Vault secret path |
| config | JSONB | Configuration overrides |
| status | VARCHAR(20) | `active`, `inactive` |
| last_health_check | TIMESTAMPTZ | Last connection test |
| health_status | VARCHAR(20) | `healthy`, `unhealthy` |

#### `{tenant}.workflows`
Verification workflow definitions.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| name | VARCHAR(100) | Workflow name |
| description | TEXT | Workflow description |
| status | VARCHAR(20) | `draft`, `active`, `archived` |
| is_default | BOOLEAN | Default workflow for tenant |
| definition | JSONB | Workflow steps: `{"steps": [...], "version": 1|2}` |
| endpoint_slug | VARCHAR(100) UNIQUE | Public API endpoint slug |
| created_by | UUID | Creator user |
| deleted_at | TIMESTAMPTZ | Soft delete |

#### `{tenant}.forms`
Custom forms with field bindings to workflows.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| name | VARCHAR(255) | Form name |
| slug | VARCHAR(100) UNIQUE | URL-safe slug |
| description | TEXT | Form description |
| status | VARCHAR(20) | `draft`, `published`, `archived` |
| config | JSONB | Sections, fields, bindings, visibility rules |
| created_by | UUID | Creator user |
| deleted_at | TIMESTAMPTZ | Soft delete |

#### `{tenant}.form_flows`
Multi-section form flows with pipelines and decision rules.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| name | VARCHAR(255) | Form flow name |
| description | TEXT | Description |
| slug | VARCHAR(100) UNIQUE | URL-safe slug |
| config | JSONB | Sections, pipelines, decision rules |
| settings | JSONB | `{ defaultDecision, ... }` |
| status | VARCHAR(50) | `draft`, `published`, `archived` |
| deleted_at | TIMESTAMPTZ | Soft delete |

#### `{tenant}.form_flow_submissions`
Tracking form flow completion with pipeline results.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| form_flow_id | UUID (FK) | References form_flows |
| status | VARCHAR(50) | `in_progress`, `completed`, `approved`, `denied`, `review` |
| current_section_id | VARCHAR(255) | Active section |
| section_states | JSONB | Per-section status tracking |
| collected_data | JSONB | All collected + enrichment data |
| verification_ids | JSONB | Array of linked verification IDs |

#### `{tenant}.decision_rules`
Decision rules for workflow evaluation.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| name | VARCHAR(100) | Rule name |
| description | TEXT | Rule description |
| workflow_id | UUID | Associated workflow (nullable) |
| priority | INT | Evaluation order (higher = first) |
| is_active | BOOLEAN | Whether rule is active |
| conditions | JSONB | `[{field, operator, value}]` |
| action | JSONB | `{decision, reason}` |
| deleted_at | TIMESTAMPTZ | Soft delete |

#### `{tenant}.verifications`
Verification execution records.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| external_id | VARCHAR(100) | External reference ID |
| workflow_id | UUID | Workflow used |
| status | VARCHAR(30) | `pending`, `in_progress`, `completed`, `failed` |
| subject_type | VARCHAR(20) | `individual`, `business` |
| subject_data_encrypted | BYTEA | Encrypted PII |
| subject_data_hash | VARCHAR(64) | SHA-256 hash for dedup |
| final_decision | VARCHAR(30) | `approved`, `denied`, `review` |
| decision_reasons | JSONB | Array of reasons |
| risk_score | DECIMAL(5,2) | Calculated risk (0-100) |
| metadata | JSONB | Additional context |
| source | VARCHAR(50) | `api`, `dashboard`, `form`, `sdk` |
| ip_address | VARCHAR(45) | Request IP |
| original_decision | VARCHAR(30) | Pre-override decision |
| overridden_by | UUID | User who overrode |
| overridden_at | TIMESTAMPTZ | Override timestamp |
| override_reason | TEXT | Reason for override |
| started_at / completed_at | TIMESTAMPTZ | Execution times |

#### `{tenant}.verification_checks`
Individual provider check results within a verification.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| verification_id | UUID (FK) | Parent verification |
| step_id | VARCHAR(100) | Workflow step identifier |
| provider_code | VARCHAR(50) | Provider used |
| check_type | VARCHAR(50) | Check type executed |
| status | VARCHAR(30) | `pending`, `completed`, `failed`, `skipped` |
| result_code | VARCHAR(50) | Provider result code |
| result_message | TEXT | Human-readable result |
| result_data | JSONB | Full provider response |
| latency_ms | INT | Execution time |
| retry_count | INT | Number of retries |
| started_at / completed_at | TIMESTAMPTZ | Execution times |

#### `{tenant}.step_executions`
Step-level execution records with rule evaluation (V2 workflows).

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| verification_id | UUID (FK) | Parent verification |
| step_id | VARCHAR(100) | Step identifier |
| step_index | INT | Step order |
| provider_code | VARCHAR(50) | Provider used |
| check_type | VARCHAR(50) | Check type |
| status | VARCHAR(30) | Execution status |
| provider_result | JSONB | Provider response data |
| rule_evaluation | JSONB | Rules evaluated + results (V2) |
| decision | VARCHAR(30) | Step-level decision |
| decision_reason | TEXT | Reason |
| latency_ms | INT | Execution time |

#### `{tenant}.api_keys`
Tenant API keys for public API access.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| name | VARCHAR(100) | Key name |
| key_hash | VARCHAR(255) UNIQUE | SHA-256 hash of full key |
| key_prefix | VARCHAR(12) | First 12 chars for lookup |
| environment | VARCHAR(20) | `sandbox`, `production` |
| permissions | JSONB | `["verification:create", "verification:read"]` |
| rate_limit | INT | Requests per hour |
| last_used_at | TIMESTAMPTZ | Last usage |
| expires_at | TIMESTAMPTZ | Expiration |
| created_by | UUID | Creator |
| revoked_at | TIMESTAMPTZ | Revocation time |

#### `{tenant}.cases`
Manual review cases.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| case_number | VARCHAR(20) UNIQUE | Human-readable case number |
| verification_id | UUID | Linked verification |
| status | VARCHAR(30) | `open`, `in_review`, `resolved`, `closed` |
| priority | VARCHAR(20) | `low`, `normal`, `high`, `critical` |
| assigned_to | UUID | Assigned reviewer |
| resolution | VARCHAR(50) | Resolution type |
| resolution_notes | TEXT | Resolution details |
| resolved_by | UUID | Resolver |
| resolved_at | TIMESTAMPTZ | Resolution time |

#### `{tenant}.verification_notes`
Audit trail and manual review comments.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| verification_id | UUID (FK) | Parent verification |
| author_id | UUID | Note author |
| author_name | VARCHAR(200) | Author display name |
| content | TEXT | Note content |
| created_at | TIMESTAMPTZ | Creation time |

#### `{tenant}.webhook_endpoints`
Tenant webhook configuration.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| url | TEXT | Webhook delivery URL |
| description | TEXT | Endpoint description |
| secret | TEXT | HMAC signing secret |
| events | TEXT[] | Subscribed event types |
| is_active | BOOLEAN | Whether endpoint is active |

#### `{tenant}.webhook_deliveries`
Webhook delivery log.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| webhook_endpoint_id | UUID (FK) | Target endpoint |
| event_type | VARCHAR(100) | Event type (e.g., `verification.completed`) |
| event_id | VARCHAR(200) | Unique event identifier |
| payload | JSONB | Delivery payload |
| status | VARCHAR(20) | `pending`, `delivered`, `failed`, `exhausted` |
| attempts | INT | Delivery attempts |
| last_attempt_at | TIMESTAMPTZ | Last attempt time |
| next_retry_at | TIMESTAMPTZ | Next retry scheduled |
| response_status | INT | HTTP response status code |
| response_body | TEXT | Response body (truncated) |
| error_message | TEXT | Error details |
| completed_at | TIMESTAMPTZ | Successful delivery time |

#### `{tenant}.audit_logs`
Tenant activity audit trail.

| Column | Type | Description |
|--------|------|-------------|
| id | UUID (PK) | Auto-generated |
| event_type | VARCHAR(100) | Event type |
| event_category | VARCHAR(50) | Category |
| actor_type | VARCHAR(20) | `user`, `system`, `api` |
| actor_id | UUID | Who performed action |
| resource_type | VARCHAR(50) | Affected resource type |
| resource_id | UUID | Affected resource ID |
| action | VARCHAR(50) | Action taken |
| changes | JSONB | Before/after diff |
| metadata | JSONB | Additional context |
| ip_address | VARCHAR(45) | Request IP |

---

## 10. API Reference

All endpoints are accessed through the API Gateway with prefix `/api/v1`.

**Production base URL:** `https://api.salisverify.com/api/v1`
**Development base URL:** `http://localhost:3000/api/v1`

### 10.1 Common Headers

| Header | Required | Description |
|--------|----------|-------------|
| `Authorization` | Yes (authenticated) | `Bearer <jwt_token>` |
| `x-tenant-id` | Yes (dashboard) | Tenant UUID |
| `x-api-key` | Yes (public API) | API key for public endpoints |
| `x-user-id` | No | User UUID (from localStorage, for audit) |
| `x-user-name` | No | User name (from localStorage, for audit) |
| `x-correlation-id` | No | Request correlation ID (auto-generated if missing) |
| `Content-Type` | Yes (POST/PUT) | `application/json` |

### 10.2 Authentication (Identity Service)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/auth/login` | Public | Login with email/password. Returns JWT + refresh token |
| POST | `/auth/register` | Public | Register new tenant. Creates tenant + schema + admin user |
| POST | `/auth/refresh` | Bearer | Refresh expired JWT using refresh token |
| POST | `/auth/logout` | Bearer | Logout and blacklist token |
| GET | `/auth/me` | Bearer | Get current user profile |

**Login Request:**
```json
{
  "email": "user@example.com",
  "password": "password123",
  "tenantId": "00000000-0000-0000-0000-000000000001"
}
```

**Register Request:**
```json
{
  "companyName": "Acme Corp",
  "email": "admin@acme.com",
  "password": "SecurePass123!",
  "name": "John Admin"
}
```

### 10.3 Workflows

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/workflows` | Bearer + tenant | List all workflows |
| POST | `/workflows` | Bearer + tenant | Create workflow |
| GET | `/workflows/default` | Bearer + tenant | Get default workflow |
| GET | `/workflows/public/by-slug/:slug` | Public | Get workflow by slug |
| GET | `/workflows/:id` | Bearer + tenant | Get workflow by ID |
| PUT | `/workflows/:id` | Bearer + tenant | Update workflow |
| PATCH | `/workflows/:id` | Bearer + tenant | Partial update |
| DELETE | `/workflows/:id` | Bearer + tenant | Soft delete |
| POST | `/workflows/:id/activate` | Bearer + tenant | Activate workflow |
| POST | `/workflows/:id/archive` | Bearer + tenant | Archive workflow |

### 10.4 Verification Execution

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/verify` | API Key | Execute verification (public API) |
| POST | `/workflows/:slug/verify` | API Key | Execute by workflow slug |
| POST | `/orchestrator/execute` | Bearer + tenant | V1 execution |
| POST | `/orchestrator/execute-v2` | Bearer + tenant | V2 execution (inline rules) |
| POST | `/orchestrator/execute-by-slug` | Bearer + tenant | Execute by slug |
| POST | `/orchestrator/test` | Bearer + tenant | Test execution (dry run) |

**Execute Request:**
```json
{
  "workflowId": "uuid",
  "subjectType": "business",
  "subjectData": {
    "crNumber": "1010000001",
    "companyName": "Test Corp"
  },
  "metadata": {}
}
```

### 10.5 Verifications

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/verifications` | Bearer + tenant | List verifications (paginated) |
| GET | `/verifications/:id` | Bearer + tenant | Get verification with checks |
| POST | `/verifications/:id/override` | Bearer + tenant | Override decision |
| GET | `/verifications/:id/notes` | Bearer + tenant | List notes |
| POST | `/verifications/:id/notes` | Bearer + tenant | Add note |

**Override Request:**
```json
{
  "decision": "approved",
  "reason": "Manual review completed - all documents verified"
}
```

### 10.6 Custom Forms

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/forms` | Bearer + tenant | List forms |
| POST | `/forms` | Bearer + tenant | Create form |
| GET | `/forms/by-slug/:slug` | Bearer + tenant | Get by slug |
| GET | `/forms/public/by-slug/:slug` | Public | Public form data |
| POST | `/forms/available-fields` | Bearer + tenant | Get bindable fields |
| GET | `/forms/:id` | Bearer + tenant | Get by ID |
| PUT | `/forms/:id` | Bearer + tenant | Update |
| DELETE | `/forms/:id` | Bearer + tenant | Delete |
| POST | `/forms/:id/publish` | Bearer + tenant | Publish |
| POST | `/forms/:id/unpublish` | Bearer + tenant | Unpublish |
| POST | `/forms/:id/archive` | Bearer + tenant | Archive |
| POST | `/forms/:id/duplicate` | Bearer + tenant | Duplicate |

### 10.7 Form Flows

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/form-flows` | Bearer + tenant | List form flows |
| POST | `/form-flows` | Bearer + tenant | Create form flow |
| GET | `/form-flows/public/by-slug/:slug` | Public | Public form flow |
| GET | `/form-flows/:id` | Bearer + tenant | Get by ID |
| PUT | `/form-flows/:id` | Bearer + tenant | Update |
| DELETE | `/form-flows/:id` | Bearer + tenant | Delete |
| POST | `/form-flows/:id/publish` | Bearer + tenant | Publish |
| POST | `/form-flows/:id/unpublish` | Bearer + tenant | Unpublish |
| POST | `/form-flows/:id/duplicate` | Bearer + tenant | Duplicate |
| GET | `/form-flows/submissions/all` | Bearer + tenant | All submissions |
| GET | `/form-flows/:id/submissions` | Bearer + tenant | Submissions for flow |
| POST | `/form-flows/:id/submissions` | Bearer + tenant | Start submission |
| GET | `/form-flows/submissions/:id` | Bearer + tenant | Submission detail |
| POST | `/form-flows/submissions/:subId/sections/:secId` | Bearer + tenant | Submit section |

### 10.8 Decision Rules

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/rules` | Bearer + tenant | List rules (optional `?workflowId=`) |
| POST | `/rules` | Bearer + tenant | Create rule |
| GET | `/rules/presets` | Bearer + tenant | Get preset rules (optional `?category=`) |
| GET | `/rules/presets/categories` | Bearer + tenant | List preset rule categories |
| GET | `/rules/presets/:id` | Bearer + tenant | Get preset by ID |
| POST | `/rules/presets/:id/apply` | Bearer + tenant | Apply preset rule to workflow |
| GET | `/rules/:id` | Bearer + tenant | Get by ID |
| PUT | `/rules/:id` | Bearer + tenant | Update |
| POST | `/rules/:id/toggle` | Bearer + tenant | Toggle rule active/inactive |
| DELETE | `/rules/:id` | Bearer + tenant | Delete |

### 10.9 Provider Fields

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/fields` | None | Available fields (optional `?workflowId=`) |
| GET | `/fields/grouped` | None | Fields grouped by provider |
| GET | `/fields/operators` | None | Get operators for a field type |

### 10.10 API Keys

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api-keys` | Bearer + tenant | List API keys |
| POST | `/api-keys` | Bearer + tenant | Create API key |
| DELETE | `/api-keys/:id` | Bearer + tenant | Revoke API key |

### 10.11 Webhooks

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/orchestrator/webhooks` | Bearer + tenant | List webhooks |
| POST | `/orchestrator/webhooks` | Bearer + tenant | Create webhook |
| GET | `/orchestrator/webhooks/events/list` | Bearer + tenant | List event types |
| GET | `/orchestrator/webhooks/:id` | Bearer + tenant | Get webhook |
| PUT | `/orchestrator/webhooks/:id` | Bearer + tenant | Update webhook |
| DELETE | `/orchestrator/webhooks/:id` | Bearer + tenant | Delete webhook |
| POST | `/orchestrator/webhooks/:id/rotate-secret` | Bearer + tenant | Rotate secret |
| POST | `/orchestrator/webhooks/:id/test` | Bearer + tenant | Send test delivery |
| GET | `/orchestrator/webhooks/:id/deliveries` | Bearer + tenant | List deliveries |

**Webhook Event Types:**
- `verification.created` — New verification started
- `verification.completed` — Verification finished (any decision)
- `verification.approved` — Verification approved
- `verification.denied` — Verification denied
- `verification.review` — Verification sent to manual review
- `verification.overridden` — Decision was manually overridden

### 10.12 Providers (Catalog)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/providers` | None | List all providers |
| GET | `/providers/codes` | None | List provider codes (for dropdowns) |
| GET | `/providers/:code` | None | Get provider details |
| GET | `/providers/:code/check-types` | None | Get check types |
| GET | `/providers/:code/check-types/:checkType/fields` | None | Get rule fields for check type |

### 10.13 Tenant Provider Configuration

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/tenant/providers` | Bearer + tenant | Get available providers with config status |
| GET | `/tenant/providers/configured` | Bearer + tenant | Get configured providers only |
| GET | `/tenant/providers/:code` | Bearer + tenant | Get provider config |
| POST | `/tenant/providers/:code/configure` | Bearer + tenant | Configure with credentials |
| POST | `/tenant/providers/:code/test` | Bearer + tenant | Test connection |
| POST | `/tenant/providers/:code/test-credentials` | Bearer + tenant | Test credentials before saving |
| POST | `/tenant/providers/:code/validate` | Bearer + tenant | Validate credential format |
| DELETE | `/tenant/providers/:code` | Bearer + tenant | Remove config |

### 10.13 Tenant Lookup (Public)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/tenants/by-slug/:slug` | Public | Look up tenant by slug |
| GET | `/tenants/:id/exists` | Public | Check tenant exists |

### 10.14 Admin Auth

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/admin/auth/login` | Public | Admin login |
| POST | `/admin/auth/refresh` | Public | Refresh admin JWT |
| POST | `/admin/auth/logout` | Public | Admin logout |
| GET | `/admin/auth/me` | Admin Bearer | Get admin profile |

### 10.15 Admin Tenants

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/admin/tenants` | Admin Bearer | List tenants (paginated, with filters) |
| GET | `/admin/tenants/summary` | Admin Bearer | Summary statistics |
| GET | `/admin/tenants/:id` | Admin Bearer | Get tenant (optional `?includeStats=true`) |
| GET | `/admin/tenants/:id/stats` | Admin Bearer | Tenant usage statistics |
| GET | `/admin/tenants/:id/detailed-stats` | Admin Bearer | Detailed tenant statistics |
| POST | `/admin/tenants` | Admin Bearer | Create tenant |
| PUT | `/admin/tenants/:id` | Admin Bearer | Update tenant |
| POST | `/admin/tenants/:id/activate` | Admin Bearer | Activate tenant |
| POST | `/admin/tenants/:id/suspend` | Admin Bearer | Suspend tenant |
| PATCH | `/admin/tenants/:id/status` | Admin Bearer | Update tenant status |
| PATCH | `/admin/tenants/:id/plan` | Admin Bearer | Change tenant plan |
| DELETE | `/admin/tenants/:id` | Admin Bearer | Soft delete tenant |
| POST | `/admin/tenants/:id/users/:userId/reset-password` | Admin Bearer | Reset tenant user password |

### 10.16 Admin Providers

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/admin/providers` | Admin Bearer | Provider statistics |
| GET | `/admin/providers/list` | Admin Bearer | List all providers (including inactive) |
| POST | `/admin/providers/validate` | Admin Bearer | Validate API configuration |
| POST | `/admin/providers/refresh` | Admin Bearer | Force refresh provider configs |
| GET | `/admin/providers/available` | Admin Bearer | List available YAML definitions |
| POST | `/admin/providers/import/:code` | Admin Bearer | Import provider from YAML |
| POST | `/admin/providers` | Admin Bearer | Create new provider |
| GET | `/admin/providers/:code` | Admin Bearer | Get full provider configuration |
| PUT | `/admin/providers/:code` | Admin Bearer | Update provider |
| PUT | `/admin/providers/:code/api` | Admin Bearer | Update provider API config |
| DELETE | `/admin/providers/:code` | Admin Bearer | Delete provider (`?hard=true` for permanent) |
| POST | `/admin/providers/:code/check-types` | Admin Bearer | Create check type |
| PUT | `/admin/providers/:code/check-types/:checkType` | Admin Bearer | Update check type |
| POST | `/admin/providers/:code/check-types/:checkType/test` | Admin Bearer | Test check type |
| DELETE | `/admin/providers/:code/check-types/:checkType` | Admin Bearer | Delete check type |

### 10.17 Admin Documentation Parser

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/admin/documentation/parse` | Admin Bearer | Parse uploaded API documentation |
| POST | `/admin/documentation/parse-url` | Admin Bearer | Parse API documentation from URL |
| GET | `/admin/documentation/formats` | Admin Bearer | Get supported file formats |
| POST | `/admin/documentation/to-api-config` | Admin Bearer | Convert extracted config to ProviderApiConfig |

### 10.18 Admin Secrets

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/admin/secrets` | Admin Bearer | List platform secrets (metadata only) |
| GET | `/admin/secrets/status` | Admin Bearer | Check if secrets configured (`?keys=`) |
| POST | `/admin/secrets` | Admin Bearer | Set/create secret |
| DELETE | `/admin/secrets/:key` | Admin Bearer | Delete secret |
| GET | `/admin/secrets/audit` | Admin Bearer | Secret audit log (optional filters) |
| POST | `/admin/secrets/:key/test` | Admin Bearer | Test secret validity |

### 10.19 Admin Stats

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/admin/stats/platform` | Admin Bearer | Platform-wide statistics |
| GET | `/admin/stats/provider-usage` | Admin Bearer | Provider usage (`?days=`) |
| GET | `/admin/stats/health` | Admin Bearer | System health status |

### 10.20 Admin Audit

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/admin/audit` | Admin Bearer | List audit logs (filters: action, resourceType, actorEmail) |

### 10.21 Internal (Service-to-Service)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/internal/execute` | Internal Secret | Execute provider check |
| POST | `/internal/has-provider` | Internal Secret | Check provider availability |
| PUT | `/internal/providers/:code/check-types/:checkType/sample-response` | Internal Secret | Update sample response |

---

## 11. Infrastructure & Deployment

### 11.1 Docker Compose (Development)

Six infrastructure services defined in `docker-compose.yml`:

| Service | Image | Container | Ports | Credentials |
|---------|-------|-----------|-------|-------------|
| PostgreSQL | postgres:16-alpine | salis-postgres | 5432 | salis / salis_dev_password / salis_dev |
| Redis | redis:7-alpine | salis-redis | 6379 | No auth |
| Vault | hashicorp/vault:1.15 | salis-vault | 8200 | Token: `dev-token` |
| Elasticsearch | elasticsearch:8.11.0 | salis-elasticsearch | 9200 | Security disabled |
| MinIO | minio/minio:latest | salis-minio | 9000, 9001 | minioadmin / minioadmin |
| MailHog | mailhog/mailhog:latest | salis-mailhog | 1025, 8025 | No auth |

Volume persistence: `postgres_data`, `redis_data`, `elasticsearch_data`, `minio_data`

Network: `salis-network` (default)

### 11.2 Railway (Backend Production)

| Setting | Value |
|---------|-------|
| Project ID | `5a6945ad-7eab-4829-abf7-5a481fc4a260` |
| Environment ID | `e16f4ee0-489b-4f6c-9764-1f7a713e8192` |
| Deploy Branch | `develop` (auto-deploy on push) |
| Services | 8 NestJS services + Redis + Vault |

**Railway DNS:** Internal service-to-service communication uses `{service-name}.railway.internal`. Package name `@salis/identity-service` becomes `salisidentity-service.railway.internal`.

**Vault on Railway:** Dev mode, in-memory storage. Token: `salis-staging-vault-token`.

### 11.3 Vercel (Frontend Production)

| Dashboard | Project ID | Deploy Branch |
|-----------|-----------|--------------|
| Admin | `prj_D0NOmuFZqXLESiCWr21QeOyYC8sl` | `main` |
| Customer | `prj_lxyfKB904mK6kwpntUZrHlWn1xOL` | `main` |

**Important:** Vercel deploys from `main` only. Frontend changes on `develop` are not live until pushed to `main`:
```bash
git push origin develop:main
```

**Important:** `NEXT_PUBLIC_*` environment variables are baked at build time. Changing them in Vercel dashboard requires triggering a new deployment.

### 11.4 Cloudflare

| Configuration | Value |
|--------------|-------|
| Domain | `salisverify.com` |
| DNS | Wildcard CNAME: `*.salisverify.com → cname.vercel-dns.com` |
| API Proxy | Worker `api-proxy`: `api.salisverify.com → salisapi-gateway-production.up.railway.app` |

The Cloudflare Worker rewrites the `Host` header for Railway routing.

### 11.5 Neon (Database Production)

Managed PostgreSQL database. Connection string stored as `DATABASE_URL` in Railway service environment variables.

### 11.6 Deployment Workflow

**Backend (Railway):**
```bash
# All backend changes auto-deploy from develop
git push origin develop
```

**Frontend (Vercel):**
```bash
# Must push develop to main for Vercel deployment
git push origin develop:main
```

**Full deployment:**
```bash
git add .
git commit -m "feat: description"
git push origin develop           # Backend deploys
git push origin develop:main      # Frontend deploys
```

### 11.7 Domain Provisioning

When a new tenant registers, `DomainProvisioningService` in the identity service:
1. Converts company name to slug: "Lean Node" → `lean-node`
2. Calls Vercel API v10 to add `lean-node.salisverify.com` to customer dashboard project
3. Cloudflare wildcard CNAME resolves the subdomain to Vercel
4. Non-fatal: registration succeeds even if domain provisioning fails

For pre-existing tenants, add domains manually via Vercel dashboard or API.

---

## 12. Security

### 12.1 Multi-Tenancy Isolation

- **Schema-per-tenant:** Each tenant gets `tenant_{uuid}` PostgreSQL schema
- **Search path isolation:** `SET search_path TO "tenant_xxx", public` before every query
- **Header validation:** `TenantMiddleware` validates `x-tenant-id` against `public.tenants` table
- **Race condition protection:** `withTenantContextRetry()` handles concurrent schema switches

### 12.2 BYOK Encryption

- **Algorithm:** AES-256-GCM envelope encryption
- **KEK:** Per-tenant Key Encryption Key stored in HashiCorp Vault (`secret/data/tenants/{tenantId}/kek`)
- **DEK:** Random Data Encryption Key generated per credential, encrypted by KEK
- **Storage:** Encrypted credentials + encrypted DEK + IV + auth tag stored in DB
- **Vault failure:** `VaultCredentialService` throws `ServiceUnavailableException` if Vault is down

### 12.3 PII Encryption at Rest

- `subject_data_encrypted` in verifications table stores PII as encrypted BYTEA
- `subject_data_hash` (SHA-256) enables deduplication without decryption

### 12.4 JWT Authentication

- **Signing:** HS256 with configurable `JWT_SECRET`
- **Expiration:** Access token `JWT_EXPIRES_IN` (default 1h), refresh token `JWT_REFRESH_EXPIRES_IN` (default 7d)
- **Blacklisting:** Logout stores token in Redis until expiry
- **Refresh flow:** Client sends refresh token to `/auth/refresh` for new access token

### 12.5 API Key Management

- **Format:** Random 32-byte key, shown once on creation
- **Storage:** SHA-256 hash in `key_hash`, first 12 chars in `key_prefix` for lookup
- **Lookup:** API Gateway's `ApiKeyGuard` extracts prefix, queries DB, then compares full hash
- **Permissions:** JSON array of allowed operations (e.g., `["verification:create", "verification:read"]`)
- **Rate limiting:** Per-key configurable rate limit
- **Revocation:** Set `revoked_at` timestamp

### 12.6 CORS

**Production:** Explicit allowlist via `CORS_ALLOWED_ORIGINS` env var, supports wildcard patterns (e.g., `https://*.salisverify.com`).

**Development:** Allows all `localhost` subdomains + configured origins.

**Allowed headers:** `Content-Type`, `Authorization`, `x-tenant-id`, `x-api-key`, `x-correlation-id`, `x-user-id`, `x-user-name`

### 12.7 Rate Limiting

| Scope | Limit | Window |
|-------|-------|--------|
| Global (all endpoints) | 100 requests | 60 seconds |
| Login (`/auth/login`) | 5 requests | 15 minutes |
| Public endpoints | Varies (stricter) | Per-endpoint |

### 12.8 Webhook Security

- **Signing:** HMAC-SHA256 with per-endpoint secret
- **Header:** `X-Salis-Signature-256: sha256=<hex>`
- **Payload:** Full JSON body
- **Rotation:** `/webhooks/:id/rotate-secret` generates new secret
- **Verification example:**
  ```javascript
  const crypto = require('crypto');
  const signature = crypto.createHmac('sha256', secret)
    .update(JSON.stringify(body))
    .digest('hex');
  const isValid = `sha256=${signature}` === request.headers['x-salis-signature-256'];
  ```

### 12.9 Security Headers (Helmet)

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `X-XSS-Protection: 0`
- `Strict-Transport-Security` (production only)
- `Content-Security-Policy` (production only): `default-src 'none'; frame-ancestors 'none'`
- `Cross-Origin-Opener-Policy: same-origin` (production only)

### 12.10 Input Validation

- NestJS `ValidationPipe` with `whitelist: true` (strips unknown properties) and `transform: true`
- Class-validator decorators on DTOs
- Form flow service does NOT validate field patterns (regex) at the API level

---

## 13. Testing

### 13.1 Unit Tests

196 test files across all services. Run with:

```bash
# All tests
pnpm test

# Single service
cd services/workflow-service && pnpm test
```

### 13.2 E2E Test Scripts

Located in `scripts/e2e/`:

| Script | Tests | Coverage |
|--------|-------|---------|
| `01-basic-flow.ts` | ~10 | Basic verification flow |
| `02-form-flow.ts` | ~12 | Form flow submission lifecycle |
| `03-decision-rules.ts` | ~15 | Rule evaluation scenarios |
| `04-provider-tests.ts` | ~10 | Provider execution + BYOK |
| `05-kyb-lending-flow.ts` | 18 | KYB Saudi: 13 rules × 15 scenarios + 3 edge cases |
| `06-features-test.ts` | 18 | Webhooks, notes, override, verification list/detail |
| `07-form-builder.ts` | ~8 | Custom form builder |

### 13.3 Running E2E Tests

```bash
# Ensure all services are running (pnpm dev)
npx ts-node scripts/e2e/05-kyb-lending-flow.ts
npx ts-node scripts/e2e/06-features-test.ts
```

Test client library: `scripts/lib/test-client.ts` (uses axios, talks to API Gateway port 3000).

### 13.4 Test Credentials

| Account | Email | Password | Type |
|---------|-------|----------|------|
| Demo Tenant Admin | admin@demo.com | demo123 | Customer Dashboard |
| Platform Admin | admin@salis.com | Admin@2024! | Admin Dashboard |

Default tenant ID: `00000000-0000-0000-0000-000000000001`

### 13.5 Mock Provider Test Data

**Saudi CR Numbers:**

| CR Number | Status | Location | Notes |
|-----------|--------|----------|-------|
| 1010000001 | Active | Riyadh | Standard valid business |
| 1010000002 | Expired | — | Expired CR |
| 1010000003 | Suspended | — | Suspended CR |
| 1010000004 | Active | — | Multiple UBOs (complex ownership) |
| 2050000001 | Active | Jeddah | Different region |

**Saudi National IDs:**

| NID | Status | Notes |
|-----|--------|-------|
| 1000000001 | Valid | No issues |
| 1000000002 | Valid | Expired ID document |
| 1000000003 | — | Deceased |
| 1000000004 | Valid | PEP (Politically Exposed Person) |
| 1000000005 | Valid | Watchlist match |

---

## 14. Environment Variables

Complete reference of all environment variables. Copy from `.env.example` and customize.

### Core

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `NODE_ENV` | No | `development` | Environment: `development`, `production` |
| `LOG_LEVEL` | No | `debug` | Logging level |

### Database

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | Yes | `postgresql://salis:salis_dev_password@localhost:5432/salis_dev` | PostgreSQL connection string |
| `DATABASE_POOL_SIZE` | No | `10` | Connection pool size |

### Redis

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `REDIS_URL` | Yes | `redis://localhost:6379` | Redis connection string |

### Vault

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `VAULT_ADDR` | Yes | `http://localhost:8200` | Vault server URL |
| `VAULT_TOKEN` | Yes | `dev-token` | Vault authentication token |
| `VAULT_MOUNT_PATH` | No | `secret` | Vault KV mount path |

### Elasticsearch

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `ELASTICSEARCH_URL` | No | `http://localhost:9200` | Elasticsearch URL |
| `ELASTICSEARCH_USERNAME` | No | — | Elasticsearch username |
| `ELASTICSEARCH_PASSWORD` | No | — | Elasticsearch password |

### S3/MinIO

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `S3_ENDPOINT` | No | `http://localhost:9000` | S3-compatible endpoint |
| `S3_ACCESS_KEY` | No | `minioadmin` | S3 access key |
| `S3_SECRET_KEY` | No | `minioadmin` | S3 secret key |
| `S3_BUCKET` | No | `salis-documents` | Default bucket name |

### Authentication

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `JWT_SECRET` | Yes | — | JWT signing secret (change in production!) |
| `JWT_EXPIRES_IN` | No | `1h` | Access token expiry |
| `JWT_REFRESH_EXPIRES_IN` | No | `7d` | Refresh token expiry |

### Encryption

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `ENCRYPTION_MASTER_KEY` | Yes | — | Base64-encoded 32-byte key for PII encryption |

### Email

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `SMTP_HOST` | No | `localhost` | SMTP server host |
| `SMTP_PORT` | No | `1025` | SMTP server port |
| `SMTP_FROM` | No | `noreply@salis.dev` | Sender email address |
| `SMTP_USER` | No | — | SMTP auth username |
| `SMTP_PASSWORD` | No | — | SMTP auth password |

### Service Ports

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `API_GATEWAY_PORT` | No | `3000` | API Gateway port |
| `WORKFLOW_SERVICE_PORT` | No | `3002` | Workflow Service port |
| `ORCHESTRATOR_ENGINE_PORT` | No | `3003` | Orchestrator Engine port |
| `DECISION_ENGINE_PORT` | No | `3004` | Decision Engine port |
| `IDENTITY_SERVICE_PORT` | No | `3005` | Identity Service port |
| `FORM_FLOW_SERVICE_PORT` | No | `3006` | Form Flow Service port |
| `PROVIDER_GATEWAY_PORT` | No | `3011` | Provider Gateway port |

### Service URLs (Production/Railway)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `ORCHESTRATOR_URL` | Prod | `http://localhost:3003` | Orchestrator Engine URL |
| `WORKFLOW_SERVICE_URL` | Prod | `http://localhost:3002` | Workflow Service URL |
| `IDENTITY_SERVICE_URL` | Prod | `http://localhost:3005` | Identity Service URL |
| `PROVIDER_GATEWAY_URL` | Prod | `http://localhost:3011` | Provider Gateway URL |
| `FORM_FLOW_SERVICE_URL` | Prod | `http://localhost:3006` | Form Flow Service URL |
| `DECISION_ENGINE_URL` | Prod | `http://localhost:3004` | Decision Engine URL |
| `API_GATEWAY_URL` | Prod | `http://localhost:3000` | API Gateway URL |
| `MOCK_PROVIDER_URL` | Dev | `http://localhost:3020` | Mock Providers URL |
| `INTERNAL_SERVICE_SECRET` | Prod | — | Shared secret for service-to-service auth |

### Frontend

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | Yes | `http://localhost:3000/api` | API base URL (baked at build time) |
| `NEXT_PUBLIC_APP_NAME` | No | `Salis` | Application display name |

### CORS

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `CORS_ALLOWED_ORIGINS` | Prod | — | Comma-separated allowed origins (supports wildcards) |
| `CORS_ORIGINS` | Dev | — | Additional allowed origins for development |

### Feature Flags

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `FEATURE_MFA_ENABLED` | No | `true` | Enable MFA support |
| `FEATURE_BYOK_ENABLED` | No | `true` | Enable BYOK provider credentials |
| `FEATURE_SANDBOX_MODE` | No | `true` | Enable sandbox environment |

### Vercel (Identity Service)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `VERCEL_TOKEN` | Prod | — | Vercel API token for domain provisioning |
| `VERCEL_CUSTOMER_DASHBOARD_PROJECT_ID` | Prod | — | Vercel project ID |
| `BASE_DOMAIN` | Prod | `salisverify.com` | Base domain for tenant subdomains |

---

## 15. Common Pitfalls & Troubleshooting

### 1. Circular JSON in Pipeline Data

**Problem:** `TypeError: Converting circular structure to JSON` in form flow pipeline execution.

**Cause:** `dataContext = { input: newCollectedData }` then `newCollectedData['_dataContext'] = dataContext` creates a circular reference.

**Solution:** Always strip `input` from enrichment data before storing back into `collectedData`.

---

### 2. field.name vs field.key

**Problem:** Provider input fields show as `undefined` in forms.

**Cause:** Admin UI stores input fields with `key` property, but seed data and some code paths use `name`.

**Solution:** Use fallback pattern: `field.name || field.key` wherever input fields are accessed.

---

### 3. GlobalExceptionFilter Hides Error Messages

**Problem:** API returns generic "An unexpected error occurred" instead of real error message.

**Cause:** `GlobalExceptionFilter` catches plain `Error` objects and returns a generic message.

**Solution:** Always throw `HttpException` subclasses (`BadRequestException`, `ServiceUnavailableException`, etc.) to pass real messages through the filter.

---

### 4. npx prisma Downloads v7 (Breaking)

**Problem:** `npx prisma generate` downloads Prisma v7.x which has breaking changes.

**Cause:** `npx` resolves latest version, not the project's pinned version.

**Solution:** Always use `pnpm exec prisma` from the `packages/database/` directory.

---

### 5. Multi-Stage Docker Builds + pnpm Symlinks

**Problem:** Docker build fails with missing modules or broken imports.

**Cause:** pnpm uses symlinks for hoisted packages; multi-stage `COPY` breaks symlinks.

**Solution:** Use single-stage Docker builds for all services. Never use multi-stage with pnpm.

---

### 6. Tenant Context Race Condition

**Problem:** Queries return data from wrong tenant or `search_path` errors.

**Cause:** Module-level `tenantContextDepth` and `currentTenantId` in `packages/database/src/index.ts` are shared across async contexts. Background tasks (webhook retry scheduler, every 30s) race with API requests.

**Solution:** Use `withTenantContextRetry()` wrapper for background tasks and operations that may conflict.

---

### 7. Prisma Connection Pool + search_path

**Problem:** `SET search_path` and subsequent queries use different pool connections, causing queries to run against wrong schema.

**Cause:** Prisma's connection pool may assign different connections for `$executeRawUnsafe` and `$queryRaw`.

**Solution:** Use `prisma.$transaction(async (tx) => { await tx.$executeRawUnsafe('SET search_path ...'); await tx.$queryRaw... })` to pin a connection.

---

### 8. CORS allowedHeaders Missing

**Problem:** Browser preflight (OPTIONS) blocks requests with "header not allowed" error.

**Cause:** New custom headers (e.g., `x-user-id`) sent by frontend are not in the `allowedHeaders` list in `apps/api-gateway/src/main.ts`.

**Solution:** Add any new custom headers to the `allowedHeaders` array in `app.enableCors()`.

---

### 9. PostgreSQL Index Name 63-Character Limit

**Problem:** `CREATE INDEX` fails with name truncation error.

**Cause:** PostgreSQL limits identifier names to 63 characters. Long tenant UUIDs + descriptive names exceed this.

**Solution:** Use short prefixes: `idx_${schemaNameSafe}_vn_vid` instead of `idx_tenant_xxx_verification_notes_verification_id`.

---

### 10. NestJS Route Ordering

**Problem:** `GET /webhooks/events/list` returns 404 or matches `GET /webhooks/:id` with `id = "events"`.

**Cause:** NestJS matches routes in declaration order. Parameterized routes declared before static ones will match first.

**Solution:** Declare static routes (e.g., `@Get('events/list')`) BEFORE parameterized routes (`@Get(':id')`) in the controller.

---

### 11. Vercel Deploys from main Only

**Problem:** Frontend changes pushed to `develop` are not visible in production.

**Cause:** Vercel is configured to deploy from the `main` branch only.

**Solution:** Push develop to main: `git push origin develop:main`

---

### 12. NEXT_PUBLIC Vars Baked at Build Time

**Problem:** Changing `NEXT_PUBLIC_API_URL` in Vercel dashboard has no effect.

**Cause:** Next.js inlines `NEXT_PUBLIC_*` variables during build. Runtime changes don't take effect.

**Solution:** After changing env vars in Vercel, trigger a new deployment (push a commit or use Vercel dashboard "Redeploy").

---

### 13. Webhook Slug Format (Underscores)

**Problem:** Webhook workflow slug lookup returns no results.

**Cause:** `getWorkflowBySlug` does exact-match. Webhook slugs use underscores (`kyb_saudi_verification`), not hyphens.

**Solution:** Ensure workflow `endpoint_slug` matches exactly. Use underscores for webhook-referenced slugs.

---

### 14. V2 defaultDecision Not Applied

**Problem:** V2 workflow execution returns `null` decision when no rules match.

**Cause:** `executeV2` didn't apply `workflow.settings.defaultDecision` when no step/final rules trigger.

**Solution:** After all steps complete, if no rules matched deny/review, apply `workflow.settings.defaultDecision` (defaults to `review`).

---

### 15. Hardcoded localhost URLs

**Problem:** Production pages show `localhost:3001` links or API calls fail.

**Cause:** Frontend components had hardcoded `localhost:3001` URLs instead of using `NEXT_PUBLIC_API_URL` or relative paths.

**Solution:** Always use environment variables or relative URLs. Check `SubdomainRequired.tsx`, `TenantErrorPage.tsx`, and API client configuration.

---

### 16. User Identity Headers Not Populated

**Problem:** Audit logs show `null` for user_id and user_name.

**Cause:** Frontend sends `x-user-id` and `x-user-name` from localStorage, but these values are only set after login. Users who logged in before the feature was deployed don't have them.

**Solution:** Users must log out and back in (or hard refresh) after deployment for localStorage values to populate. The API client interceptor (`src/lib/api.ts`) reads from localStorage on every request.

---

## Appendix: Key File Reference

| File | Description |
|------|-------------|
| `infrastructure/docker/init-db.sql` | Complete database schema (741 lines) |
| `docker-compose.yml` | Docker infrastructure (6 services) |
| `scripts/dev.sh` | Development startup script (5 phases) |
| `.env.example` | Environment variable template |
| `apps/api-gateway/src/app.module.ts` | Proxy route mappings |
| `apps/api-gateway/src/main.ts` | CORS, Helmet, rate limiting config |
| `packages/database/src/index.ts` | Multi-tenant context implementation |
| `services/orchestrator-engine/src/services/executor.service.ts` | V1/V2 execution logic |
| `services/form-flow-service/src/services/pipeline-executor.service.ts` | Pipeline chaining |
| `services/provider-gateway/src/services/vault-credential.service.ts` | BYOK encryption |
| `services/provider-gateway/src/services/adapter-factory.ts` | Dynamic provider adapters |
| `services/identity-service/src/services/domain-provisioning.service.ts` | Vercel domain provisioning |
