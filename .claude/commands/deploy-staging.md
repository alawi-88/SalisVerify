# Deploy to Staging (Railway + Vercel + Neon)

Full staging deployment guide for the Salis Platform. Backend services deploy to Railway, frontends to Vercel, and database on Neon PostgreSQL.

## Prerequisites

- **Railway API Token:** Project-scoped token (create at https://railway.app/account/tokens)
- **Vercel API Token:** `<VERCEL_TOKEN_REDACTED_BEFORE_PUSH>`
- **Neon PostgreSQL:** Connection string with `?sslmode=require`
- **GitHub Repo:** `alzaid92/salis-platform`, branch `develop`
- **Git Author Email:** Must be linked to GitHub account (`254675909+alzaid92@users.noreply.github.com`)

## Railway Project Info

| Key | Value |
|-----|-------|
| Project ID | `5a6945ad-7eab-4829-abf7-5a481fc4a260` |
| Environment ID (staging) | `e16f4ee0-489b-4f6c-9764-1f7a713e8192` |
| GraphQL API | `https://backboard.railway.com/graphql/v2` |

**IMPORTANT:** Railway project-scoped tokens use the `Project-Access-Token` header (NOT `Authorization: Bearer`):
```bash
curl -s -X POST https://backboard.railway.com/graphql/v2 \
  -H "Content-Type: application/json" \
  -H "Project-Access-Token: <YOUR_TOKEN>" \
  -d '{"query": "{ project(id: \"5a6945ad-7eab-4829-abf7-5a481fc4a260\") { name } }"}'
```

## Auto-Deploy

All Railway backend services have GitHub repo triggers configured on the `develop` branch. Pushing to `develop` triggers automatic rebuilds. Vercel frontends also auto-deploy from `develop`.

## Step 1: Database Setup (Neon)

Run the init SQL against Neon to create schema, tables, and seed provider configs:

```bash
psql "$DATABASE_URL" < infrastructure/docker/init-db.sql
```

## Step 2: Create Railway Services

Each backend service needs its own Railway service. Use the GraphQL API:

```bash
# Create a service (repeat for each backend)
RAILWAY_TOKEN="61ffa271-01e1-408f-a08d-5300970ecf1f"
PROJECT_ID="5a6945ad-7eab-4829-abf7-5a481fc4a260"
ENV_ID="e16f4ee0-489b-4f6c-9764-1f7a713e8192"

curl -s -X POST https://backboard.railway.com/graphql/v2 \
  -H "Project-Access-Token: $RAILWAY_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"query\":\"mutation { serviceCreate(input: { name: \\\"<service-name>\\\", projectId: \\\"$PROJECT_ID\\\" }) { id name } }\"}"
```

### Service → Dockerfile Mapping

| Service Name | Dockerfile Path | Port |
|-------------|----------------|------|
| api-gateway | `apps/api-gateway/Dockerfile` | 3000 |
| identity-service | `services/identity-service/Dockerfile` | 3005 |
| workflow-service | `services/workflow-service/Dockerfile` | 3002 |
| orchestrator-engine | `services/orchestrator-engine/Dockerfile` | 3003 |
| decision-engine | `services/decision-engine/Dockerfile` | 3004 |
| form-flow-service | `services/form-flow-service/Dockerfile` | 3006 |
| provider-gateway | `services/provider-gateway/Dockerfile` | 3011 |
| mock-providers | `apps/mock-providers/Dockerfile` | 3020 |

### Railway Service IDs (Current)

| Service | ID |
|---------|-----|
| api-gateway | `bcb500ad-1565-4f91-93d7-0712b3d792f5` |
| identity-service | `0140184b-dd13-4349-8b6a-14a57118437d` |
| workflow-service | `839bef50-98f8-4569-b832-a82e68839b5b` |
| orchestrator-engine | `a7bb6a28-059b-4174-a150-86ac633b4d71` |
| decision-engine | `d7270ad0-cdc6-4e96-ba63-6721511a9c23` |
| form-flow-service | `4d02e41c-f180-448c-bc4e-8776cd99a1a1` |
| provider-gateway | `b027e515-8d0c-4aa9-b8e2-1a0d01245204` |
| mock-providers | `0c62fe92-c70a-4e34-8885-3fcf8c0d753a` |
| Redis | `8266c7de-5fba-4dc2-b7e0-635dfb17a0f1` |

## Step 3: Add Redis Service

```bash
curl -s -X POST https://backboard.railway.com/graphql/v2 \
  -H "Project-Access-Token: $RAILWAY_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"query\":\"mutation { serviceCreate(input: { name: \\\"Redis\\\", projectId: \\\"$PROJECT_ID\\\", source: { image: \\\"redis:7-alpine\\\" } }) { id } }\"}"
```

Redis is available to other services at `redis://Redis.railway.internal:6379`.

## Step 4: Set Environment Variables

Set variables on each service via the GraphQL API:

```bash
# Set a variable on a service
curl -s -X POST https://backboard.railway.com/graphql/v2 \
  -H "Project-Access-Token: $RAILWAY_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"query\":\"mutation { variableUpsert(input: { projectId: \\\"$PROJECT_ID\\\", environmentId: \\\"$ENV_ID\\\", serviceId: \\\"<SERVICE_ID>\\\", name: \\\"VAR_NAME\\\", value: \\\"VAR_VALUE\\\" }) }\"}"
```

### Base Variables (ALL backend services)

```
NODE_ENV=production
DATABASE_URL=<neon-connection-string-with-sslmode=require>
REDIS_URL=redis://Redis.railway.internal:6379
JWT_SECRET=<generate with: openssl rand -base64 32>
ENCRYPTION_MASTER_KEY=<generate with: openssl rand -base64 32>
INTERNAL_SERVICE_SECRET=<generate with: openssl rand -base64 32>
PLATFORM_SECRETS_MASTER_KEY=<generate with: openssl rand -base64 32>
CORS_ALLOWED_ORIGINS=https://salis-admin-dashboard.vercel.app,https://salis-customer-dashboard.vercel.app
```

### Service Inter-Communication URLs (set on api-gateway)

```
IDENTITY_SERVICE_URL=http://identity-service.railway.internal:3005
WORKFLOW_SERVICE_URL=http://workflow-service.railway.internal:3002
ORCHESTRATOR_URL=http://orchestrator-engine.railway.internal:3003
DECISION_ENGINE_URL=http://decision-engine.railway.internal:3004
FORM_FLOW_SERVICE_URL=http://form-flow-service.railway.internal:3006
PROVIDER_GATEWAY_URL=http://provider-gateway.railway.internal:3011
MOCK_PROVIDER_URL=http://mock-providers.railway.internal:3020
```

### Additional Per-Service Variables

| Service | Extra Variables |
|---------|----------------|
| identity-service | `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` |
| provider-gateway | `PLATFORM_SECRET_KEY` (generate with `openssl rand -base64 32`) |
| form-flow-service | `PROVIDER_GATEWAY_URL`, `DECISION_ENGINE_URL` |
| api-gateway | All `*_SERVICE_URL` vars above |

## Step 5: Configure Dockerfiles on Railway

Each service needs `RAILWAY_DOCKERFILE_PATH` set to its Dockerfile location:

```bash
# Example for api-gateway
curl -s -X POST https://backboard.railway.com/graphql/v2 \
  -H "Project-Access-Token: $RAILWAY_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"query\":\"mutation { variableUpsert(input: { projectId: \\\"$PROJECT_ID\\\", environmentId: \\\"$ENV_ID\\\", serviceId: \\\"bcb500ad-fb18-4477-88f1-0cfc0d1c614c\\\", name: \\\"RAILWAY_DOCKERFILE_PATH\\\", value: \\\"apps/api-gateway/Dockerfile\\\" }) }\"}"
```

## Step 6: Deploy Frontend (Vercel)

### Admin Dashboard
```bash
# Create Vercel project (or connect via Vercel dashboard)
# Root directory: apps/admin-dashboard
# Production branch: develop
# Build uses vercel.json: cd ../.. && npx turbo build --filter=@salis/admin-dashboard

# Set env var
curl -s -X POST "https://api.vercel.com/v10/projects/prj_D0NOmuFZqXLESiCWr21QeOyYC8sl/env" \
  -H "Authorization: Bearer $VERCEL_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"key":"NEXT_PUBLIC_API_URL","value":"https://salisapi-gateway-production.up.railway.app","type":"plain","target":["production","preview"]}'
```

### Customer Dashboard
```bash
# Root directory: apps/customer-dashboard
# Production branch: develop

curl -s -X POST "https://api.vercel.com/v10/projects/prj_lxyfKB904mK6kwpntUZrHlWn1xOL/env" \
  -H "Authorization: Bearer $VERCEL_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"key":"NEXT_PUBLIC_API_URL","value":"https://salisapi-gateway-production.up.railway.app","type":"plain","target":["production","preview"]}'
```

## Step 7: Trigger Deploys

```bash
# Redeploy a Railway service
curl -s -X POST https://backboard.railway.com/graphql/v2 \
  -H "Project-Access-Token: $RAILWAY_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"query\":\"mutation { serviceInstanceRedeploy(serviceId: \\\"<SERVICE_ID>\\\", environmentId: \\\"$ENV_ID\\\") }\"}"
```

## Step 8: Verify Deployment

1. Check API Gateway health:
```bash
curl -s https://salisapi-gateway-production.up.railway.app/health
```

2. Check Railway service status:
```bash
curl -s -X POST https://backboard.railway.com/graphql/v2 \
  -H "Project-Access-Token: $RAILWAY_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"query\":\"query { project(id: \\\"$PROJECT_ID\\\") { services { edges { node { name status } } } } }\"}"
```

3. Check Vercel deployments:
```bash
curl -s "https://api.vercel.com/v6/deployments?projectId=prj_D0NOmuFZqXLESiCWr21QeOyYC8sl&limit=1" \
  -H "Authorization: Bearer $VERCEL_TOKEN" | jq '.deployments[0] | {state, url}'
```

4. Visit dashboards:
   - Admin: https://salis-admin-dashboard.vercel.app
   - Customer: https://salis-customer-dashboard.vercel.app

## Dockerfile Pattern (CRITICAL)

All backend services use **single-stage** builds. **Never use multi-stage** — pnpm symlinks break during COPY.

Key rules:
- `pnpm exec prisma generate` must run from `packages/database/` (prisma binary only installed there)
- `apk add --no-cache openssl` is required for Prisma on Alpine
- `|| true` on tsc for packages to avoid breaking on type-only errors
- Use `pnpm exec nest build` (not `npx`) to avoid downloading different versions

## Troubleshooting

| Problem | Solution |
|---------|----------|
| `Command "prisma" not found` | Run from `packages/database/`: `cd packages/database && pnpm exec prisma generate` |
| `@prisma: not found` after COPY | Switch to single-stage Dockerfile (pnpm symlinks break multi-stage) |
| `PLATFORM_SECRET_KEY is required` | Generate and set: `openssl rand -base64 32` |
| Redis `ECONNREFUSED` | Ensure Redis service exists and URL is `redis://Redis.railway.internal:6379` |
| Vercel "no git user" | Set `git config user.email "254675909+alzaid92@users.noreply.github.com"` |
| Vercel preview returns 401 | Promote via `POST /v2/deployments/{id}/aliases` |
| TypeScript `unknown` in JSX | Use `!!value &&` instead of `value &&` for `Record<string, unknown>` |
| CORS `Not allowed by CORS` | `CORS_ALLOWED_ORIGINS` supports wildcards (`https://*.vercel.app`). Check `matchesOrigin()` in `main.ts` |
| Railway token "Not Authorized" | Project tokens use `Project-Access-Token` header, NOT `Authorization: Bearer` |
| Customer dashboard "Organization not found" | `extractSubdomain()` skips `.vercel.app` domains; set `NEXT_PUBLIC_TENANT_SLUG=demo` or rely on auto-fallback |
| Admin login "Invalid email or password" | Use `admin@salis.com` / `Admin@2024!` (platform admin), NOT `admin@demo.com` (tenant user) |
