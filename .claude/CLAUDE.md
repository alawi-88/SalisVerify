# Salis Platform - Claude Code Rules

## Project Overview

Salis Platform is an enterprise identity verification and fraud prevention orchestration platform with **BYOK (Bring Your Own Keys)** support. It orchestrates multiple provider APIs to verify business (KYB) and individual (KYC) information.

---

## Project Structure

### Repository Layout
```
salis-platform/
├── apps/
│   ├── admin-dashboard/      # Salis internal admin UI (Next.js, port 3010)
│   ├── api-gateway/          # Main API gateway (NestJS, port 3000)
│   ├── customer-dashboard/   # Tenant customer UI (Next.js, port 3001)
│   └── mock-providers/       # Mock provider server (Express, port 3020)
├── services/
│   ├── decision-engine/      # Rule evaluation (NestJS, port 3004)
│   ├── form-flow-service/    # Form flow management & execution (NestJS, port 3006)
│   ├── identity-service/     # Auth, users, tenant creation (NestJS, port 3005)
│   ├── orchestrator-engine/  # Verification orchestration (NestJS, port 3003)
│   ├── provider-gateway/     # Provider integrations + BYOK (NestJS, port 3011)
│   └── workflow-service/     # Workflow management (NestJS, port 3002)
├── packages/
│   ├── database/             # Prisma schema & client
│   ├── embed-sdk/            # Embeddable form SDK
│   └── shared/               # Shared types & utilities
├── infrastructure/
│   └── docker/               # Docker configs, init SQL, seed files, migrations
└── scripts/
    ├── dev.sh                # Main development startup script
    └── e2e/                  # End-to-end test scripts
```

### Services Reference
| Service | Port | Description | Key Dependencies |
|---------|------|-------------|------------------|
| api-gateway | 3000 | Central routing, CORS, rate limiting | All services |
| customer-dashboard | 3001 | Multi-tenant customer UI | API Gateway |
| workflow-service | 3002 | Workflow CRUD, form management | Standalone |
| orchestrator-engine | 3003 | Verification orchestration, PII encryption | Provider Gateway, Decision Engine |
| decision-engine | 3004 | Decision rule evaluation, risk scoring | Database |
| identity-service | 3005 | Auth (JWT), tenant creation, domain provisioning | Database, Redis, Vercel API |
| form-flow-service | 3006 | Form flows, pipeline execution | Orchestrator, Provider Gateway |
| admin-dashboard | 3010 | Salis internal admin UI | API Gateway |
| provider-gateway | 3011 | External API adapters, BYOK, Vault | HashiCorp Vault |
| mock-providers | 3020 | Mock Saudi providers for testing | Standalone |

### Infrastructure (Docker Compose)
| Service | Port | Purpose |
|---------|------|---------|
| PostgreSQL 16 | 5432 | Primary database (multi-tenant schemas) |
| Redis 7 | 6379 | Token blacklist, caching |
| Vault 1.15 | 8200 | Secrets management (BYOK credentials) |
| Elasticsearch 8.11 | 9200 | Audit logs, analytics |
| MinIO | 9000/9001 | S3-compatible object storage |
| MailHog | 1025/8025 | Email testing |

---

## Deployment

### Branch Strategy (CRITICAL)
| Branch | Deploys To | Platform |
|--------|-----------|----------|
| `develop` | Staging backend | Railway (auto-deploy) |
| `main` | Production frontend | Vercel (auto-deploy) |

- All dev work on `develop` → merge to `main` when ready
- **NEVER push directly to `main`** — always merge from `develop`
- To deploy frontend: `git push origin develop:main`
- `NEXT_PUBLIC_*` env vars are baked at build time — changing them on Vercel requires a new deployment

### Production URLs
| Service | URL | Platform |
|---------|-----|----------|
| Admin Dashboard | `admin.salisverify.com` | Vercel |
| Customer Dashboard | `{tenant}.salisverify.com` | Vercel (individual domains) |
| Registration | `salisverify.com/register` | Vercel |
| API Gateway | `api.salisverify.com` | Cloudflare Worker → Railway |

### API Routing
Cloudflare Worker (`api-proxy`) proxies `api.salisverify.com` → `salisapi-gateway-production.up.railway.app` with Host header rewrite. Railway custom domains don't work reliably with Cloudflare proxy, hence the Worker.

### Wildcard SSL Limitation
Vercel can't provision wildcard certs with external DNS (Cloudflare). Each tenant subdomain must be added individually to Vercel. The `DomainProvisioningService` handles this automatically on tenant registration.

---

## Production Deployment Guide (New Instance)

### Prerequisites
- GitHub repo with the codebase
- Railway account
- Vercel account
- Neon (or other managed PostgreSQL) account
- Cloudflare account with a domain
- A domain name (e.g., `yourdomain.com`)

### Step 1: Database (Neon)
1. Create a Neon project
2. Get the connection string: `postgresql://user:pass@host/dbname?sslmode=require`
3. Connect via psql and run `infrastructure/docker/init-db.sql` to create all schemas
4. Run `scripts/seed-demo.sh` SQL portions to create the demo tenant

### Step 2: Railway Backend
1. Create a new Railway project
2. Add a **Redis** service (Railway template)
3. For each backend service, create a Docker service pointing to GitHub repo:
   - `api-gateway`, `identity-service`, `workflow-service`, `orchestrator-engine`, `decision-engine`, `form-flow-service`, `provider-gateway`, `mock-providers`
4. Each service needs its own Dockerfile (already in the repo under each service directory)
5. Set the **root directory** for each service in Railway settings (e.g., `/` since Dockerfiles reference from monorepo root)

**Critical**: Railway strips `@` and `/` from pnpm package names for DNS. `@salis/identity-service` → `salisidentity-service.railway.internal`

6. Set shared env vars on ALL backend services:
```
NODE_ENV=production
DATABASE_URL=<neon-connection-string>
REDIS_URL=redis://Redis.railway.internal:6379
JWT_SECRET=<generate: openssl rand -base64 32>
JWT_EXPIRES_IN=1h
JWT_REFRESH_EXPIRES_IN=7d
ENCRYPTION_MASTER_KEY=<generate: openssl rand -base64 32>
INTERNAL_SERVICE_SECRET=<generate: openssl rand -base64 32>
PLATFORM_SECRETS_MASTER_KEY=<generate: openssl rand -base64 32>
```

7. Set inter-service URLs on **api-gateway**:
```
IDENTITY_SERVICE_URL=http://salisidentity-service.railway.internal:3005
WORKFLOW_SERVICE_URL=http://salisworkflow-service.railway.internal:3002
ORCHESTRATOR_URL=http://salisorchestrator-engine.railway.internal:3003
DECISION_ENGINE_URL=http://salisdecision-engine.railway.internal:3004
FORM_FLOW_SERVICE_URL=http://salisform-flow-service.railway.internal:3006
PROVIDER_GATEWAY_URL=http://salisprovider-gateway.railway.internal:3011
MOCK_PROVIDER_URL=http://salismock-providers.railway.internal:3020
```

8. Set the same inter-service URLs on services that call each other:
   - **form-flow-service**: needs `ORCHESTRATOR_URL`, `PROVIDER_GATEWAY_URL`, `DECISION_ENGINE_URL`
   - **orchestrator-engine**: needs `PROVIDER_GATEWAY_URL`, `DECISION_ENGINE_URL`

9. Set CORS on **api-gateway**:
```
CORS_ALLOWED_ORIGINS=https://admin.yourdomain.com,https://*.yourdomain.com
```

### Step 3: HashiCorp Vault (Railway)
1. Create a new Railway service
2. Set Docker image: `hashicorp/vault:1.15`
3. Start command: `vault server -dev -dev-root-token-id=your-vault-token -dev-listen-address=0.0.0.0:8200`
4. Port: 8200
5. Set env vars on **provider-gateway**:
```
VAULT_ADDR=http://vault.railway.internal:8200
VAULT_TOKEN=your-vault-token
```

**Note**: Dev mode uses in-memory storage (credentials lost on restart). For production, use Vault with persistent storage or a managed secrets service.

### Step 4: Vercel Frontend
1. Create two Vercel projects:
   - **admin-dashboard**: Import from GitHub, set root directory to `apps/admin-dashboard`
   - **customer-dashboard**: Import from GitHub, set root directory to `apps/customer-dashboard`
2. Both projects use `vercel.json` for build config (already in repo)
3. Set env vars on both:
```
NEXT_PUBLIC_API_URL=https://api.yourdomain.com/api
```
4. Set production branch to `main`

### Step 5: Domain Setup (Cloudflare)
1. Add your domain to Cloudflare
2. DNS records:
   - `admin` → CNAME → `cname.vercel-dns.com` (DNS only, not proxied)
   - `*` → CNAME → `cname.vercel-dns.com` (DNS only, not proxied) — wildcard for tenant subdomains
3. Create Cloudflare Worker (`api-proxy`) for API routing:
   - Route: `api.yourdomain.com/*`
   - Worker fetches from Railway backend URL with Host header rewrite
4. Add domains in Vercel:
   - admin-dashboard project: `admin.yourdomain.com`
   - customer-dashboard project: `yourdomain.com`, `demo.yourdomain.com`

### Step 6: Vercel Domain Auto-Provisioning
Set env vars on **identity-service** (Railway):
```
VERCEL_TOKEN=<create at vercel.com/account/tokens>
VERCEL_CUSTOMER_DASHBOARD_PROJECT_ID=<from Vercel project Settings → General>
BASE_DOMAIN=yourdomain.com
```

This enables automatic subdomain creation when new tenants register.

### Step 7: Verify
1. API health: `curl https://api.yourdomain.com/api/v1/health`
2. Admin login: `https://admin.yourdomain.com` (admin@salis.com / Admin@2024!)
3. Customer login: `https://demo.yourdomain.com` (admin@demo.com / demo123)
4. Register new tenant: `https://yourdomain.com/register` → subdomain auto-created
5. BYOK: Configure a provider with real API credentials → save → test connection

### Staging Audit Checklist
After any deployment, verify:
- [ ] API Gateway responds to health check
- [ ] Admin dashboard loads and login works
- [ ] Customer dashboard loads on demo subdomain
- [ ] Tenant list shows in admin dashboard
- [ ] Provider catalog loads in customer dashboard
- [ ] BYOK provider configuration saves and tests successfully
- [ ] Form flows list and execute
- [ ] Public forms accessible via slug
- [ ] New tenant registration creates subdomain automatically
- [ ] All inter-service communication works (form submission triggers pipeline)

---

## Architecture Deep Dive

### Multi-Tenant Database
- **Schema isolation**: Each tenant gets `tenant_<uuid>` PostgreSQL schema
- **Public schema**: Shared platform data (tenants, provider_catalog, admin_users, workflow_slugs)
- **Tenant schema**: Isolated data (users, provider_configs, workflows, forms, form_flows, verifications, api_keys, cases)
- Created via `create_tenant_schema(tenant_id UUID, tenant_slug VARCHAR)` PostgreSQL function

### Tenant Routing (Customer Dashboard)
1. **Middleware** (`src/middleware.ts`): Extracts subdomain from hostname, sets `tenant-slug` cookie
2. **TenantProvider** (`src/lib/tenant-context.tsx`): Calls `GET /v1/tenants/by-slug/{slug}` to resolve tenant
3. **SubdomainRequired** (`src/components/SubdomainRequired.tsx`): Shown when no subdomain (dynamic URLs based on `window.location`)
4. **TenantErrorPage** (`src/components/TenantErrorPage.tsx`): Shown when tenant not found (dynamic URLs)
5. **Auth redirect**: After registration, `buildTenantUrl(slug)` in `auth-context.tsx` redirects to `{slug}.salisverify.com`

### Auth Flow
- **JWT tokens**: accessToken (1h) + refreshToken (7d), stored in localStorage + cookie
- **Cookie domain**: `.salisverify.com` (cross-subdomain in production), `.localhost` (dev)
- **Auto-refresh**: Every 50 minutes or on mount if expiring within 5 minutes
- **Token blacklist**: Redis-backed via `TokenBlacklistService` for logout/revocation
- **Middleware protection**: Checks `accessToken` cookie, redirects to `/login` if missing

### Pipeline Execution
- **Form flow submission**: User submits section → triggers `onComplete` pipeline
- **Enrichments**: Call provider APIs, store results in `DataContext`
- **Dot-notation paths**: `wathiq.data.contactInfo.mobileNo`, supports array indexing `ubos[0].nameEn`
- **Pipeline chaining**: Up to 10 levels deep via loop
- **Decision rules**: Evaluated after enrichments, first matching rule wins
- **Default decision**: When no rules match, uses `formFlow.settings.defaultDecision` (defaults to `'review'`)
- **Audit trail**: `_pipelineAudit` in `collectedData` stores full execution trace

### BYOK Credential Encryption
- **Algorithm**: AES-256-GCM envelope encryption (two-key model)
- **KEK (Key Encryption Key)**: Per-tenant, stored in Vault at `secret/data/tenants/{tenantId}/kek`
- **DEK (Data Encryption Key)**: Random per credential, encrypted with KEK
- **Storage**: Vault at `secret/data/tenants/{tenantId}/providers/{providerId}`
- **Flow**: Encrypt credentials with DEK → encrypt DEK with KEK → store both in Vault
- **Retrieval**: Fetch encrypted DEK → decrypt with KEK → decrypt credentials with DEK
- **VaultCredentialService**: Checks `vaultAvailable` flag on init, throws `ServiceUnavailableException` if Vault unreachable

### Domain Provisioning
- **Service**: `services/identity-service/src/services/domain-provisioning.service.ts`
- **Trigger**: Called during `registerTenant()` after schema initialization
- **API**: `POST https://api.vercel.com/v10/projects/{projectId}/domains` with `{ name: "{slug}.salisverify.com" }`
- **Non-fatal**: Logs warning if env vars missing or API fails, never blocks registration
- **Idempotent**: 409 (already exists) treated as success
- **Env vars**: `VERCEL_TOKEN`, `VERCEL_CUSTOMER_DASHBOARD_PROJECT_ID`, `BASE_DOMAIN`

---

## Workflow System

### Concepts
1. **Workflow** - A verification flow with multiple steps
2. **Step** - Calls a provider API (e.g., Wathiq, Veriphone)
3. **Rule** - Evaluates API response and makes decisions (approve/deny/review)
4. **Rule Card** - UI representation that creates 2 backend rules (THEN + ELSE)

### Two Decision Settings
#### 1. Step Default Outcome (`step.defaultAction`)
- What happens when NO RULES MATCH for this specific step
- Options: `continue`, `deny`, `review`

#### 2. Workflow Default Decision (`workflow.settings.defaultDecision`)
- Final verdict when all steps complete without triggering deny/review
- Options: `approved`, `denied`, `review`
- Default for new workflows: `approved`

### Decision Flow
| All Steps Pass | `defaultDecision` | Final Result |
|----------------|-------------------|--------------|
| ✅ Yes | `approved` | **APPROVED** |
| ✅ Yes | `review` | **MANUAL REVIEW** |
| ❌ No (deny) | Any | **DENIED** |
| ❌ No (review) | Any | **MANUAL REVIEW** |

### Rule Card → Backend Rules
```
Card: IF crCapital >= 30000 THEN Verified ELSE Not Verified
Backend Rules:
  Rule 1: crCapital >= 30000 → continue (Verified)
  Rule 2: crCapital < 30000 → deny (Not Verified)
```

---

## Mock Providers (Testing)

### Mock Wathiq Provider (`mock_wathiq`)
- **Base URL:** `http://localhost:3020/api/wathiq`
- **Credential Schema:** `api_key` (snake_case)
- **Check Types:** info, fullinfo, status, owners, managers (all use `/{id}` path)

### Test CR Number Patterns
| Pattern | Response |
|---------|----------|
| `7013995753` | Valid active company (crCapital: 25000) |
| `0000xxxxxx` | CR_NOT_FOUND error (404) |
| `9999xxxxxx` | Expired CR (status.id: 2) |
| `8888xxxxxx` | Cancelled CR (status.id: 3) |
| `7777xxxxxx` | Under Review CR (status.id: 4) |

### KYB Lending Test Scenarios (scripts/e2e/05-kyb-lending-flow.ts)
- 18 tests, 13 rules × 15 scenarios + 3 edge cases
- CR: 7010000001 + NID: 1000000001 → APPROVE
- CR: 9999000002 + NID: 1000000002 → DENY (expired)
- CR: 0000000011 + NID: 1000000011 → DENY (not found)

---

## Environment Variables Reference

### All Backend Services (shared)
```
NODE_ENV=production
DATABASE_URL=<postgresql-connection-string>
REDIS_URL=redis://Redis.railway.internal:6379
JWT_SECRET=<generated>
JWT_EXPIRES_IN=1h
JWT_REFRESH_EXPIRES_IN=7d
ENCRYPTION_MASTER_KEY=<generated-base64-32-bytes>
INTERNAL_SERVICE_SECRET=<generated>
PLATFORM_SECRETS_MASTER_KEY=<generated>
```

### API Gateway (port 3000)
```
CORS_ALLOWED_ORIGINS=https://admin.salisverify.com,https://*.salisverify.com
IDENTITY_SERVICE_URL=http://salisidentity-service.railway.internal:3005
WORKFLOW_SERVICE_URL=http://salisworkflow-service.railway.internal:3002
ORCHESTRATOR_URL=http://salisorchestrator-engine.railway.internal:3003
DECISION_ENGINE_URL=http://salisdecision-engine.railway.internal:3004
FORM_FLOW_SERVICE_URL=http://salisform-flow-service.railway.internal:3006
PROVIDER_GATEWAY_URL=http://salisprovider-gateway.railway.internal:3011
MOCK_PROVIDER_URL=http://salismock-providers.railway.internal:3020
```

### Identity Service (port 3005)
```
VERCEL_TOKEN=<vercel-api-token>
VERCEL_CUSTOMER_DASHBOARD_PROJECT_ID=<vercel-project-id>
BASE_DOMAIN=salisverify.com
```

### Provider Gateway (port 3011)
```
VAULT_ADDR=http://vault.railway.internal:8200
VAULT_TOKEN=<vault-token>
```

### Frontend (Vercel, build-time)
```
NEXT_PUBLIC_API_URL=https://api.salisverify.com/api
```

---

## Important Files

### Frontend (customer-dashboard)
| File | Purpose |
|------|---------|
| `src/middleware.ts` | Subdomain extraction, route protection |
| `src/lib/tenant-context.tsx` | Tenant resolution via slug API |
| `src/lib/auth-context.tsx` | JWT auth, token refresh, `buildTenantUrl()` |
| `src/lib/api-url.ts` | `buildApiUrl()` helper |
| `src/components/SubdomainRequired.tsx` | "No subdomain" error page (dynamic URLs) |
| `src/components/TenantErrorPage.tsx` | "Tenant not found" error page (dynamic URLs) |
| `src/components/form-flow-builder/` | Multi-section form editor |
| `src/components/form-flow-renderer/` | Form execution component |

### Backend (identity-service)
| File | Purpose |
|------|---------|
| `src/services/tenant-creation.service.ts` | Tenant registration flow (slug → DB → schema → domain) |
| `src/services/domain-provisioning.service.ts` | Vercel domain auto-provisioning |
| `src/services/auth.service.ts` | JWT auth, login, register |

### Backend (provider-gateway)
| File | Purpose |
|------|---------|
| `src/adapters/adapter-factory.ts` | Routes to provider adapters, builds config with `inputFieldsByCheckType` |
| `src/adapters/configurable.adapter.ts` | Dynamic provider loading, raw response mode, test connection |
| `src/services/vault-credential.service.ts` | Vault integration, AES-256-GCM encryption |
| `src/services/tenant-provider.service.ts` | BYOK provider configuration |

### Backend (form-flow-service)
| File | Purpose |
|------|---------|
| `src/services/executor.service.ts` | Pipeline orchestration |
| `src/services/pipeline-executor.service.ts` | Enrichment chaining, dot-notation resolution |

### Database
| File | Purpose |
|------|---------|
| `infrastructure/docker/init-db.sql` | Full schema creation (public + tenant function) |
| `infrastructure/docker/seed-kyb-lending-flow.sql` | KYB Lending demo data |
| `infrastructure/docker/seed-wathiq.sql` | Real Wathiq provider config |

---

## Build & Dev

### Quick Start
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis/salis-feature
pnpm docker:up        # Start Docker infrastructure
pnpm dev              # Start all services with Turbo
```

### TypeScript Compilation
```bash
# Use node directly (not npx tsc — npx has issues)
node /path/to/node_modules/typescript/bin/tsc --project tsconfig.json
```

### Database Operations
```bash
pnpm db:generate      # Generate Prisma client
pnpm db:migrate       # Run migrations
# Reseed:
docker exec -i salis-postgres psql -U salis -d salis_dev < infrastructure/docker/seed-wathiq.sql
```

### Deploying Changes
```bash
# Backend (Railway auto-deploys from develop):
git push origin develop

# Frontend (Vercel auto-deploys from main):
git push origin develop:main

# Both:
git push origin develop && git push origin develop:main
```

---

## Common Pitfalls

### Backend
- **Circular JSON**: `dataContext = { input: data }` then `data['_dataContext'] = dataContext` creates circular ref. Always strip `input` before storing back.
- **GlobalExceptionFilter hides errors**: Plain `Error` messages become "An unexpected error occurred" when `NODE_ENV=production`. Use `HttpException` subclasses (e.g., `ServiceUnavailableException`) to pass real messages through.
- **field.name vs field.key**: Admin UI stores input_fields with `key` property, seed data uses `name`. Always use fallback: `const fieldName = field.name || field.key`
- **npx prisma downloads v7.x (breaking)**: Always use `pnpm exec prisma` from `packages/database/`

### Frontend
- **Tenant header**: API calls need `x-tenant-id` header (demo tenant: `00000000-0000-0000-0000-000000000001`)
- **Vercel deploys from main only**: Frontend changes on `develop` won't be live until merged to `main`
- **NEXT_PUBLIC_ vars baked at build time**: Changing them on Vercel dashboard requires a new deployment

### Docker
- **Never use multi-stage Docker builds with pnpm** — symlinks break between stages
- **openssl required in Alpine** for Prisma: `RUN apk add --no-cache openssl`
- **pnpm exec for workspace binaries**: `pnpm exec prisma generate`, `pnpm exec nest build`

### Railway
- **DNS name stripping**: `@salis/identity-service` → `salisidentity-service.railway.internal`
- **Private networking**: `.railway.internal` only works between Railway services, not from external

---

## Railway Reference

### Service IDs
| Service | Railway Service ID |
|---------|-------------------|
| api-gateway | `bcb500ad-1565-4f91-93d7-0712b3d792f5` |
| identity-service | `0140184b-dd13-4349-8b6a-14a57118437d` |
| workflow-service | `839bef50-98f8-4569-b832-a82e68839b5b` |
| orchestrator-engine | `a7bb6a28-059b-4174-a150-86ac633b4d71` |
| decision-engine | `d7270ad0-cdc6-4e96-ba63-6721511a9c23` |
| form-flow-service | `4d02e41c-f180-448c-bc4e-8776cd99a1a1` |
| provider-gateway | `b027e515-8d0c-4aa9-b8e2-1a0d01245204` |
| mock-providers | `0c62fe92-c70a-4e34-8885-3fcf8c0d753a` |
| Redis | `8266c7de-5fba-4dc2-b7e0-635dfb17a0f1` |

- **Project ID**: `5a6945ad-7eab-4829-abf7-5a481fc4a260`
- **Environment ID**: `e16f4ee0-489b-4f6c-9764-1f7a713e8192`

### Vercel Projects
- **Admin Dashboard**: `prj_D0NOmuFZqXLESiCWr21QeOyYC8sl`
- **Customer Dashboard**: `prj_lxyfKB904mK6kwpntUZrHlWn1xOL`

---

## Development Process Rules

### Before Writing Code
1. Describe approach first — wait for approval
2. Ask clarifying questions if requirements are ambiguous
3. Research industry-standard approaches

### Task Scope
4. Break down large tasks — if >3 files, break into smaller tasks first

### After Writing Code
5. List what could break and suggest tests
6. Bug fixing: write a reproducing test first, then fix

### Continuous Improvement
7. Every correction → add a new rule to this CLAUDE.md

---

## Coding Standards

### TypeScript
- Strict TypeScript with proper types
- Prefer interfaces over types for object shapes
- Use `unknown` instead of `any` when possible

### React/Next.js
- Functional components with hooks
- `'use client'` directive only when needed
- TailwindCSS for styling (dark theme: slate colors)

### Backend (NestJS)
- Dependency injection
- Proper logging with `this.logger.debug/log/error`
- Detailed error messages for debugging
- Use `HttpException` subclasses (not plain `Error`) for user-facing errors in production

---

## Test Credentials

### Demo Tenant
- **Tenant slug**: `demo`
- **Tenant ID**: `00000000-0000-0000-0000-000000000001`
- **Customer login**: admin@demo.com / demo123

### Admin Dashboard
- **Login**: admin@salis.com / Admin@2024!

---

## Supported Providers

| Provider | Category | Operations |
|----------|----------|-----------|
| Wathiq (real) | Saudi Business | CR info, fullinfo, status, owners, managers |
| mock_wathiq | Testing | Same as Wathiq but mock data |
| Saudi CR | Saudi Business | Commercial registration lookup |
| Saudi Credit | Saudi Financial | Credit bureau check |
| Saudi Phone | Saudi Telecom | Phone number verification |
| Saudi Screening | Saudi Compliance | PEP, sanctions, adverse media |
| Veriphone | International | Phone validation |
| Equifax | International | Credit Report, Identity Check, KYC |
| Experian | International | Credit Report, Business Report |
| Veriff | International | Document Verification, Face Match |
| OFAC | International | Sanctions Screening |

---

## Forms Feature (Salis Apply)

### Infrastructure
| Component | Location | Description |
|-----------|----------|-------------|
| Forms Page | `/forms/page.tsx` | Lists Form Flows and Workflow Forms |
| Form Flow Builder | `/forms/flows/[id]/page.tsx` | Multi-stage form editor |
| Submissions Dashboard | `/forms/submissions/page.tsx` | View all submissions |
| Submission Detail | `/forms/submissions/[id]/page.tsx` | View individual submission |
| Embed Code Generator | `/forms/flows/[id]/embed/page.tsx` | Get embed codes |
| Public Form Renderer | `/f/[slug]/page.tsx` | Public form page |

### Embed SDK
`@salis/embed-sdk` (`/packages/embed-sdk/`) — modal overlay, callbacks for completion/error, customizable themes.

### Form Flow Submission Lifecycle
```
POST /form-flows/public/{slug}/start → submissionId
POST /form-flows/submissions/{id}/sections/{sectionId} → next section or result
GET /form-flows/submissions/{id} → full submission with decision
```

---

## Available Skills

- `/build-all` - Build all services and apps
- `/restart-services` - Stop and restart all services with Docker
- `/check-logs` - View recent service logs
- `/audit-codebase` - Comprehensive codebase audit against master plan
- `/worktree-status` - Cross-worktree status & merge actions
- `/deploy-staging` - Staging deployment guide with steps and verification
