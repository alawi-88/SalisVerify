# Salis Platform - Master Plan & Blueprint

## Last Updated: February 17, 2026

---

## 🎯 STRATEGIC VISION

### Salis = "Grid for Saudi Arabia"

Salis is an **identity and verification orchestration platform** modeled after [Grid (gridverify.com)](https://gridverify.com) but optimized for the **Saudi Arabian market**. We provide:

1. **BYOK (Bring Your Own Keys)** - Tenants configure their own API credentials for verification providers
2. **Workflow Orchestration** - Visual workflow builder with step-by-step verification logic
3. **Provider Agnostic** - Dynamic provider integration via ConfigurableAdapter
4. **Multi-Tenant Architecture** - Complete tenant isolation with schema-per-tenant

### The End Game: "Salis Apply" (Dynamic Application Forms)

Like Grid's **"Grid Apply"** feature, our ultimate goal is to **generate Dynamic Application Forms** directly from Workflow definitions:

```
Workflow JSON Definition
    │
    ▼
┌─────────────────────────────────────┐
│     SALIS APPLY FORM GENERATOR      │
│  - Reads workflow steps             │
│  - Extracts inputFields per step    │
│  - Generates embeddable form UI     │
│  - Maps form data to API inputs     │
└─────────────────────────────────────┘
    │
    ▼
Embeddable Form (iframe/SDK/API)
    │
    ▼
End-User Fills Form → Verification Executes
```

**Key Insight:** The `inputFields` defined in each workflow step will drive the form fields. The workflow JSON becomes both the **execution blueprint** AND the **form schema**.

### Current Focus: Form Builder UX & Production Hardening

We are in **Phase 3: Salis Apply (Forms)** — the form builder is functional, now focusing on UX polish, verification integration, and production readiness:

- ✅ Workflow V2 schema with embedded rules
- ✅ Step-by-step execution with rule evaluation
- ✅ BYOK credential management
- ✅ E2E testing suite (16/16 passing)
- ✅ Input/Output field validation
- ✅ Form Flow Builder with multi-stage conditional forms
- ✅ Public form rendering & submission execution
- ✅ Unified verification UX (all 7 onComplete types exposed)
- 🔄 Webhook notifications
- 🔄 White-label branding

---

## 🔴 HARD RULES (NON-NEGOTIABLE)

These 9 rules must be followed at all times. Violations require immediate correction.

### Rule 1: Production Ready Only
- **NO** workarounds or temporary fixes
- **NO** hardcoded values (URLs, IDs, credentials)
- **NO** placeholder code or TODOs in production paths
- Every commit must be deployable

### Rule 2: Dynamic & User-Friendly
- All data comes from database or API, never hardcoded
- UI must be intuitive without documentation
- Error messages must be actionable
- Loading states for all async operations

### Rule 3: Debug by Solving Entire Use Cases
- Don't fix symptoms, fix root causes
- Test the complete user flow, not just the changed code
- If one thing breaks, check related systems

### Rule 4: Security-Minded
- Never log sensitive data (credentials, PII)
- Always validate input on both client and server
- Use parameterized queries, never string concatenation
- Encrypt secrets at rest (Vault integration)

### Rule 5: Best Practices Always
- Follow established patterns in the codebase
- Consistent naming conventions
- Proper error handling with try/catch
- TypeScript strict mode compliance

### Rule 6: Think Before Solving
- Understand the problem before writing code
- Consider edge cases upfront
- Plan the solution architecture first

### Rule 7: Update Plan as Tasks Finish
- Keep this document current
- Mark completed items with dates
- Add new discoveries and learnings

### Rule 8: Mock Data from API Structure
- Mock responses must match actual API response structure
- Use `sampleResponse` from database for testing
- No hardcoded mock data in frontend

### Rule 9: Provider APIs are Dynamic & Modular
- Providers are defined in database, not code
- Check types, rule fields, and endpoints are configurable
- ConfigurableAdapter handles any API structure

---

## 📊 PROJECT STATUS OVERVIEW

| Category | Status | Completion |
|----------|--------|------------|
| Core Architecture | ✅ Complete | 100% |
| Backend Services | ✅ Complete | 95% |
| Customer Dashboard | 🟡 Partially Complete | 85% |
| Admin Dashboard | 🟡 Partially Complete | 70% |
| Form Builder UX | ✅ Complete | 95% |
| Provider Integration | 🟡 Partially Complete | 60% |
| API Gateway & CORS | ✅ Complete | 100% |
| Testing Infrastructure | 🔴 Needs Work | 30% |
| Production Readiness | 🟡 Partially Complete | 50% |

---

## ✅ COMPLETED WORK

### Phase 1: Core Architecture (100% Complete)
- [x] Monorepo structure with pnpm workspaces
- [x] Shared packages (@salis/database, @salis/shared-types)
- [x] Multi-tenant database schema with tenant isolation
- [x] V2 workflow types with embedded rules
- [x] `endpointSlug` field for workflow API access

### Phase 2: Backend Services (95% Complete)
- [x] **API Gateway (Port 3000)**
  - Request routing to microservices via http-proxy-middleware
  - Tenant authentication via x-tenant-id header
  - API key validation
  - Centralized CORS handling (all downstream services delegate to gateway)
  - Helmet security headers (CSP, HSTS, X-Frame-Options, etc.)
  - CORS header stripping on proxy responses (defense-in-depth)
- [x] **Workflow Service (Port 3002)**
  - CRUD operations for workflows
  - `findBySlug()` for endpoint-based access
  - Automatic slug generation
  - V2 schema with embedded rules
  - Tenant lookup (`/tenants/by-slug/:slug`)
- [x] **Orchestrator Engine (Port 3003)**
  - `executeV2()` with inline rule evaluation
  - Step-by-step execution with decision logic
  - Risk score calculation
  - Support for AND/OR/THEN connectors
- [x] **Provider Gateway (Port 3011)**
  - Provider catalog API
  - ConfigurableAdapter for dynamic APIs
  - BYOK credential management
  - Tenant provider configuration
  - Document parser for OpenAPI specs
- [x] **Form Flow Service (Port 3006)**
  - Form flow CRUD with multi-section definitions
  - ExecutorService with pipeline execution and decision rules
  - Section onComplete types: `trigger_workflow | run_pipeline | evaluate_rules | goto_section | create_case | show_success | show_failure`
  - Auto-execute fallback for backward compatibility
  - Pipeline chaining with dot-notation data path references
  - `_pipelineAudit` in collectedData for audit trail
  - Public form submission endpoint
- [x] **Identity Service (Port 3005)**
  - JWT authentication (login, register, refresh, logout)
  - Password reset flow (forgot-password, reset-password)
  - User profile endpoint (`/auth/me`)
  - Tenant-scoped user management
- [x] **Decision Engine (Port 3004)**
  - Decision rule evaluation service
  - Three-valued logic (approve/deny/review)
  - Configurable rule conditions with priority ordering
- [x] **Mock Providers (Port 3020)**
  - `mock_wathiq` with 5 check types for testing
  - Simulated API responses matching real provider structure

### Phase 3: API Endpoints (100% Complete)
- [x] `POST /api/v1/workflows/:slug/verify` - Workflow-specific verification
- [x] `POST /api/v1/verify` - General verification endpoint
- [x] `GET /api/v1/providers` - List provider catalog
- [x] `GET /api/v1/providers/:code/check-types` - Get check types
- [x] `GET /api/v1/providers/:code/check-types/:type/fields` - Get rule fields
- [x] `POST /api/v1/tenant/providers/:code/configure` - BYOK configuration
- [x] `POST /api/v1/admin/providers` - Create provider (admin)
- [x] `POST /api/v1/admin/documentation/parse` - Parse OpenAPI specs

### Phase 4: Customer Dashboard UI (85% Complete)
- [x] Dark theme base CSS and layout
- [x] Sidebar navigation with SALIS logo
- [x] Dashboard home page with metrics
- [x] Workflow list page with status management
- [x] Workflow builder with StepRulesBuilder
- [x] StepConnector for AND/OR/THEN logic
- [x] Provider BYOK configuration modal
- [x] API Keys management page
- [x] Form Flow Builder with visual canvas
- [x] **Unified Verification UX** — all 7 onComplete types exposed in form builder
  - SectionSettingsPanel with grouped action types (Verification / Navigation / Terminal)
  - SectionNode with colored verification badges (Workflow=purple, Pipeline=blue, Rules=amber)
  - FlowCanvas with pipeline/rule outcome branch lines
  - FormFlowBuilder with conflict detection warnings (5 warning types) and "Fix →" links
  - PipelineBuilder with section usage tracking and context banners
  - DecisionRulesBuilder with available data paths and pipeline dependency warnings
  - UnifiedFlowDiagram with type-aware connections and auto-execute indicators
- [x] Submissions Dashboard with filtering
- [x] Submission Detail Page
- [x] Embed Code Generator (direct link, iframe, SDK)
- [x] Tenant-based subdomain routing (`demo.localhost:3001`)
- [ ] Verifications history page (needs polish)
- [ ] Dark theme for all modals
- [ ] Form validation improvements

### Phase 5: Admin Dashboard UI (70% Complete)
- [x] Provider catalog management
- [x] Add new provider with document upload
- [x] Provider detail page with check types
- [x] Edit check type modal with rule fields
- [x] Tenant management page
- [ ] Dark theme (currently light only)
- [ ] Settings page improvements
- [ ] Audit logs page

### Phase 6: Provider Integration (60% Complete)
- [x] Wathiq provider created from YAML
- [x] Wathiq check type (cr_lookup) with rule fields
- [x] Veriphone provider configured
- [x] Veriphone check type (phone_verify)
- [ ] BYOK credentials configured and tested
- [ ] Real API calls validated
- [ ] Error handling for provider failures

---

## 🟡 PARTIALLY COMPLETE / IN PROGRESS

### Database Schema Issues (Blocking)
**Problem:** Prisma infers UUID type for string values that look like UUIDs, causing type mismatches with TEXT columns.

**Affected Files:**
- `services/provider-gateway/src/services/provider-config.service.ts`

**Current Workaround:** Using `String()` to force text type, but needs proper fix.

**Proper Solution Options:**
1. Change database columns from TEXT to UUID type
2. Use Prisma's `Prisma.sql` for explicit type handling
3. Add explicit `::text` casts in all raw queries

### Provider BYOK Configuration
**Status:** UI works, credentials not fully saved/tested

**Wathiq API:**
- API Key: `dEKzR1IzZA2aoaLTU1uAecdBy5JFZQeV`
- Base URL: `https://api.wathq.sa/commercial-registration`
- Test CR Number: `7013995753`

**Veriphone API:**
- API Key: `D53A338BB1EB4160A1211D4633CDBDFC`
- Test Phone: `+966508665562`

### Workflow Testing
**Status:** WorkflowTestPanel exists but not fully integrated

**What's Done:**
- Test panel component created
- Dynamic input field generation from provider check types
- Mock response generation from sampleResponse

**What's Missing:**
- Integration into workflow edit page
- Real API execution mode
- Test results display and history

---

## 🔴 NEEDS WORK

### 1. End-to-End Testing Flow
**Priority: HIGH**

Create complete user journey test:
1. Create Wathiq provider (from YAML) ✅
2. Create Veriphone provider ✅
3. Configure BYOK credentials for both ❌
4. Create Saudi KYB workflow with Wathiq step ❌
5. Create Phone Verification workflow with Veriphone ❌
6. Test workflows with real API calls ❌
7. View verification results ❌

### 2. Production Readiness
**Priority: HIGH**

- [ ] Health check endpoints (`/health`, `/ready`) for all services
- [ ] Error handling & retries for provider calls
- [ ] Circuit breaker pattern for provider resilience
- [ ] Request logging with correlation IDs
- [ ] Rate limiting on API Gateway
- [ ] Graceful shutdown handling

### 3. UI/UX Improvements
**Priority: MEDIUM**

- [ ] Complete dark theme for Admin Dashboard
- [ ] Form validation with inline errors
- [ ] Loading skeletons instead of spinners
- [ ] Toast notifications for actions
- [ ] Keyboard shortcuts

### 4. Testing Infrastructure
**Priority: MEDIUM**

- [ ] Unit tests for services
- [ ] Integration tests for API endpoints
- [ ] E2E tests for critical flows
- [ ] Test data seeding scripts

### 5. Developer Experience
**Priority: LOW**

- [ ] OpenAPI/Swagger documentation
- [ ] Postman collection
- [ ] TypeScript SDK for API
- [ ] CLI tool for common operations

---

## 🏗️ ARCHITECTURE

```
┌─────────────────────────────────────────────────────────────────┐
│                         FRONTENDS                                │
├─────────────────────────────┬───────────────────────────────────┤
│   Customer Dashboard (3001) │     Admin Dashboard (3010)        │
│   - Workflows               │     - Providers                   │
│   - Form Flows (Builder)    │     - Tenants                     │
│   - Provider BYOK           │     - Check Types                 │
│   - API Keys                │     - Settings                    │
│   - Submissions             │     - Platform Stats              │
│   - Verifications           │     - Audit Logs                  │
└─────────────────────────────┴───────────────────────────────────┘
                                    │
┌─────────────────────────────────────────────────────────────────┐
│                      API GATEWAY (3000)                          │
│  CORS: Centralized origin callback (strips downstream headers)  │
│  Helmet: Security headers (CSP, HSTS, XFO — no CORP/COOP/COEP) │
│  Routes (via http-proxy-middleware):                              │
│  /workflows/*           → Workflow Service (3002)                │
│  /workflows/:slug/verify → WorkflowVerifyController (local)     │
│  /form-flows/*          → Form Flow Service (3006)               │
│  /providers/*           → Provider Gateway (3011)                │
│  /auth/*                → Identity Service (3005)                │
│  /tenants/*             → Workflow Service (3002)                │
│  /verify                → VerifyController (local)               │
│  /api-keys/*            → API Key Controller (local)             │
└─────────────────────────────────────────────────────────────────┘
                                    │
    ┌──────────────┬────────────────┼────────────────┬─────────────┐
    │              │                │                │             │
    ▼              ▼                ▼                ▼             ▼
┌──────────┐ ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐
│Workflow  │ │Form Flow │  │Provider  │  │Identity  │  │Orchestr. │
│Service   │ │Service   │  │Gateway   │  │Service   │  │Engine    │
│ (3002)   │ │ (3006)   │  │ (3011)   │  │ (3005)   │  │ (3003)   │
├──────────┤ ├──────────┤  ├──────────┤  ├──────────┤  ├──────────┤
│- CRUD    │ │- FormFlow│  │- Catalog │  │- JWT Auth│  │- Execute │
│- Slug    │ │- Executor│  │- BYOK    │  │- Register│  │- Rules   │
│- Tenants │ │- Pipeline│  │- Adapters│  │- Password│  │- Risk    │
│- Forms   │ │- Decision│  │- Docs    │  │- Profile │  │- Scores  │
└──────────┘ └──────────┘  └──────────┘  └──────────┘  └──────────┘
    │              │                │                │             │
    └──────────────┴────────────────┼────────────────┴─────────────┘
                                    │
          ┌─────────────────────────┼─────────────────────────┐
          │                         │                         │
          ▼                         ▼                         ▼
  ┌───────────────┐         ┌───────────────┐         ┌───────────────┐
  │  PostgreSQL   │         │    Redis      │         │    Vault      │
  │  (salis_db)   │         │   (Cache)     │         │  (Secrets)    │
  ├───────────────┤         └───────────────┘         └───────────────┘
  │ - Tenants     │
  │ - Workflows   │         ┌───────────────┐
  │ - Form Flows  │         │Mock Providers │
  │ - Submissions │         │   (3020)      │
  │ - Providers   │         │- mock_wathiq  │
  │ - Check Types │         │- 5 check types│
  │ - API Keys    │         └───────────────┘
  │ - Users       │
  └───────────────┘
```

---

## 📁 COMPLETE FILE REFERENCE

### Project Root Structure
```
/Users/abdulzaid/Desktop/Claude-code-projects/salis/salis-platform/
├── apps/
│   ├── api-gateway/          # Port 3000 - Main API entry point
│   ├── customer-dashboard/   # Port 3001 - Tenant-facing UI (demo.localhost:3001)
│   └── admin-dashboard/      # Port 3010 - Platform admin UI
├── services/
│   ├── workflow-service/     # Port 3002 - Workflow CRUD + tenant lookup
│   ├── orchestrator-engine/  # Port 3003 - Verification execution
│   ├── form-flow-service/    # Port 3006 - Form flow builder + executor
│   ├── identity-service/     # Port 3005 - Authentication (JWT)
│   ├── decision-engine/      # Port 3004 - Decision rule evaluation
│   ├── provider-gateway/     # Port 3011 - Provider integration + BYOK
│   └── mock-providers/       # Port 3020 - Test providers (mock_wathiq)
├── packages/
│   ├── database/             # @salis/database - Prisma client
│   ├── shared/               # @salis/shared - Shared types + utilities
│   └── embed-sdk/            # @salis/embed-sdk - Embeddable form SDK
├── infrastructure/
│   └── docker/               # Docker compose, init scripts
├── .env                      # Environment variables (DATABASE_URL, etc.)
└── pnpm-workspace.yaml       # Monorepo workspace config

Worktrees:
├── salis-platform/           # main branch
├── salis-feature/            # develop branch (active development)
└── salis-hotfix/             # hotfix branch
```

### Backend Services - Detailed File Map

#### API Gateway (`apps/api-gateway/`)
```
src/
├── main.ts                           # Bootstrap: enableCors() → helmet() → pipes/filters
├── app.module.ts                     # Route config: maps paths → proxy middlewares
├── controllers/
│   ├── workflow-verify.controller.ts # POST /workflows/:slug/verify (local)
│   ├── verify.controller.ts          # POST /verify (local)
│   ├── api-keys.controller.ts        # API key CRUD (local)
│   ├── apply.controller.ts           # Public apply endpoints
│   └── form.controller.ts            # Public form endpoints
├── services/
│   └── api-key.service.ts            # API key validation
├── middleware/
│   ├── tenant.middleware.ts          # Extract x-tenant-id header
│   └── proxy.middleware.ts           # http-proxy-middleware (strips CORS headers)
│       ├── WorkflowServiceProxyMiddleware   → localhost:3002
│       ├── FormFlowServiceProxyMiddleware   → localhost:3006
│       ├── OrchestratorProxyMiddleware      → localhost:3003
│       ├── ProviderGatewayProxyMiddleware   → localhost:3011
│       └── IdentityServiceProxyMiddleware   → localhost:3005
└── guards/
    └── api-key.guard.ts              # API key authentication guard
```

#### Workflow Service (`services/workflow-service/`)
```
src/
├── main.ts                           # App bootstrap, port 3002
├── workflow.module.ts                # Module config
├── controllers/
│   └── workflow.controller.ts        # CRUD endpoints
├── services/
│   └── workflow.service.ts           # Business logic
│       ├── create()                  # Create workflow
│       ├── findAll()                 # List workflows
│       ├── findOne()                 # Get by ID
│       ├── findBySlug()              # Get by endpoint slug
│       ├── update()                  # Update workflow
│       ├── delete()                  # Delete workflow
│       ├── activate()                # Set status=active
│       └── archive()                 # Set status=archived
└── dto/
    └── workflow.dto.ts               # Request/response types
```

#### Orchestrator Engine (`services/orchestrator-engine/`)
```
src/
├── main.ts                           # App bootstrap, port 3003
├── orchestrator.module.ts            # Module config
├── controllers/
│   └── orchestrator.controller.ts    # POST /execute
├── services/
│   ├── orchestrator.service.ts       # Main execution logic
│   │   ├── executeV2()               # Execute V2 workflow
│   │   ├── executeStep()             # Execute single step
│   │   └── evaluateStepRules()       # Evaluate rules for step
│   └── rule-evaluator.ts             # Rule evaluation engine
│       ├── evaluateCondition()       # Single condition check
│       ├── evaluateConditionGroup()  # AND/OR groups
│       └── resolveFieldValue()       # Extract value from response
└── types/
    └── execution.types.ts            # Execution result types
```

#### Provider Gateway (`services/provider-gateway/`)
```
src/
├── main.ts                           # App bootstrap, port 3011
├── provider-gateway.module.ts        # Module config
├── controllers/
│   ├── providers.controller.ts       # GET /providers (catalog)
│   ├── provider-config.controller.ts # Admin CRUD for providers
│   ├── tenant-providers.controller.ts# BYOK configuration
│   ├── internal.controller.ts        # Service-to-service calls
│   └── document-parser.controller.ts # OpenAPI parsing
├── services/
│   ├── provider-config.service.ts    # Provider CRUD logic
│   │   ├── createProvider()          # Create in catalog
│   │   ├── createCheckType()         # Add check type
│   │   ├── updateCheckType()         # Update check type
│   │   └── deleteProvider()          # Remove provider
│   ├── tenant-provider.service.ts    # BYOK management
│   │   ├── configureProvider()       # Save credentials
│   │   ├── testConnection()          # Test API connection
│   │   └── getCredentialFields()     # Get required fields
│   ├── document-parser.service.ts    # Parse OpenAPI specs
│   └── vault-credential.service.ts   # Vault integration
├── adapters/
│   ├── adapter.factory.ts            # Create adapter instances
│   ├── configurable-adapter.ts       # Dynamic API adapter
│   └── static/
│       └── randomuser.adapter.ts     # Static adapter example
└── types/
    └── provider.types.ts             # Provider interfaces
```

#### Form Flow Service (`services/form-flow-service/`)
```
src/
├── main.ts                           # Bootstrap, port 3006 (no CORS - gateway handles it)
├── form-flow.module.ts               # Module config
├── controllers/
│   └── form-flow.controller.ts       # CRUD + submission endpoints
├── services/
│   ├── form-flow.service.ts          # Form flow CRUD logic
│   └── executor.service.ts           # *** Core execution engine ***
│       ├── executeSection()          # Process a section submission
│       ├── onComplete handling:      # if/else chain (lines 216-274):
│       │   ├── trigger_workflow      # → call workflow verify
│       │   ├── run_pipeline          # → run specific pipeline by ID
│       │   ├── evaluate_rules        # → evaluate decision rules
│       │   ├── goto_section          # → redirect to target section
│       │   ├── create_case           # → create review case
│       │   ├── show_success/failure  # → terminal states
│       │   └── (null/empty)          # → auto-execute all pipelines
│       └── pipeline-executor.ts      # Pipeline chaining with enrichments
└── dto/
    └── form-flow.dto.ts              # Request/response types
```

#### Identity Service (`services/identity-service/`)
```
src/
├── main.ts                           # Bootstrap, port 3005 (no CORS - gateway handles it)
├── identity.module.ts                # Module config
├── controllers/
│   └── auth.controller.ts            # Login, register, refresh, logout, me
└── services/
    └── auth.service.ts               # JWT token management, password hashing
```

### Frontend Apps - Detailed File Map

#### Customer Dashboard (`apps/customer-dashboard/`)
```
src/
├── app/
│   ├── layout.tsx                    # Root layout with sidebar
│   ├── page.tsx                      # Dashboard home
│   ├── providers/page.tsx            # BYOK configuration
│   ├── workflows/                    # Workflow management
│   ├── forms/                        # Form flow management
│   │   ├── page.tsx                  # Form flows list
│   │   ├── flows/[id]/page.tsx       # Form flow builder (edit)
│   │   ├── flows/[id]/embed/page.tsx # Embed code generator
│   │   └── submissions/              # Submission management
│   ├── api-keys/page.tsx             # API key management
│   └── verifications/page.tsx        # Verification history
├── components/
│   ├── layout/
│   │   └── sidebar.tsx               # Navigation sidebar
│   ├── form-flow-builder/            # *** Form Builder Components ***
│   │   ├── FormFlowBuilder.tsx       # Main builder: tabs, warnings, conflict detection
│   │   ├── FlowCanvas.tsx            # Visual canvas with section nodes + connections
│   │   ├── SectionNode.tsx           # Individual section: verification badges, type info
│   │   ├── SectionSettingsPanel.tsx  # Section config: all 7 onComplete types, branches
│   │   ├── PipelineBuilder.tsx       # Pipeline config with section usage tracking
│   │   ├── DecisionRulesBuilder.tsx  # Decision rules with data path context
│   │   └── UnifiedFlowDiagram.tsx    # Read-only flow diagram with type-aware connections
│   ├── workflow/
│   │   ├── StepRulesBuilder.tsx      # Workflow rule builder
│   │   └── StepConnector.tsx         # AND/OR/THEN connector
│   ├── ui/index.tsx                  # Shared UI components
│   └── providers.tsx                 # TenantProvider + React Query wrapper
├── lib/
│   ├── api.ts                        # API client (axios) + FormFlowOnCompleteType types
│   ├── api-url.ts                    # buildApiUrl() utility
│   ├── tenant-context.tsx            # Subdomain-based tenant resolution
│   └── auth-api.ts                   # Authentication API client
└── styles/
    └── globals.css                   # Dark theme CSS
```

#### Admin Dashboard (`apps/admin-dashboard/`)
```
src/
├── app/
│   ├── layout.tsx                    # Root layout
│   ├── page.tsx                      # Admin overview
│   ├── providers/
│   │   ├── page.tsx                  # Provider list
│   │   ├── new/
│   │   │   └── page.tsx              # Add provider
│   │   └── [code]/
│   │       └── page.tsx              # Provider detail
│   ├── tenants/
│   │   └── page.tsx                  # Tenant management
│   └── settings/
│       └── page.tsx                  # Platform settings
├── components/
│   ├── Sidebar.tsx                   # Navigation
│   ├── DocumentUploader.tsx          # Upload API docs
│   └── ExtractionPreview.tsx         # Preview extracted endpoints
└── lib/
    └── api.ts                        # Admin API client
```

### Shared Packages - Detailed File Map

#### @salis/database (`packages/database/`)
```
src/
└── index.ts                          # Prisma client export
    ├── prisma                        # PrismaClient instance
    ├── withTenantContext()           # Set tenant schema
    └── db                            # Alias for prisma

prisma/
└── schema.prisma                     # Database schema definition
```

**Important Note:** `packages/database/src/index.ts` loads dotenv from multiple paths to find `.env`:
```typescript
config({ path: resolve(process.cwd(), '.env') });
config({ path: resolve(process.cwd(), '../.env') });
config({ path: resolve(process.cwd(), '../../.env') });
config({ path: resolve(process.cwd(), '../../../.env') });
```

---

## 🗄️ DATABASE SCHEMA

### Connection Details
```
Host: localhost (Docker container: salis-postgres)
Port: 5432
Database: salis_db
User: salis
Password: (from .env POSTGRES_PASSWORD)
```

### Public Schema Tables

#### `tenants`
```sql
CREATE TABLE public.tenants (
  id TEXT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(100) UNIQUE NOT NULL,
  plan VARCHAR(50) DEFAULT 'free',
  settings JSONB DEFAULT '{}',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

#### `provider_catalog`
```sql
CREATE TABLE public.provider_catalog (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  logo_url TEXT,
  documentation_url TEXT,
  is_active BOOLEAN DEFAULT true,
  supported_operations JSONB DEFAULT '[]',
  credential_schema JSONB DEFAULT '{}',
  api_config JSONB DEFAULT '{}',
  output_fields JSONB DEFAULT '[]',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

#### `provider_check_types`
```sql
CREATE TABLE public.provider_check_types (
  id TEXT PRIMARY KEY,
  provider_id TEXT REFERENCES provider_catalog(id) ON DELETE CASCADE,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  rule_fields JSONB DEFAULT '[]',
  input_fields JSONB DEFAULT '[]',
  endpoint_config JSONB,
  sample_response JSONB DEFAULT '{}',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(provider_id, code)
);
```

### Tenant Schema Tables (created per tenant)

#### `{tenant_id}.workflows`
```sql
CREATE TABLE workflows (
  id TEXT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  endpoint_slug VARCHAR(100) UNIQUE,
  status VARCHAR(20) DEFAULT 'draft',
  is_default BOOLEAN DEFAULT false,
  definition JSONB NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

#### `{tenant_id}.api_keys`
```sql
CREATE TABLE api_keys (
  id TEXT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  key_hash TEXT NOT NULL,
  key_prefix VARCHAR(20) NOT NULL,
  environment VARCHAR(20) DEFAULT 'sandbox',
  created_at TIMESTAMP DEFAULT NOW(),
  revoked_at TIMESTAMP
);
```

#### `{tenant_id}.provider_configs`
```sql
CREATE TABLE provider_configs (
  id TEXT PRIMARY KEY,
  provider_code TEXT NOT NULL,
  name VARCHAR(255),
  environment VARCHAR(20) DEFAULT 'sandbox',
  credentials_encrypted TEXT,
  status VARCHAR(20) DEFAULT 'active',
  health_status VARCHAR(20),
  last_health_check TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

---

## 🔌 API REFERENCE

### API Gateway (Port 3000)

#### Authentication
All requests require either:
- Header: `x-tenant-id: {tenant-uuid}` (for internal/dashboard calls)
- Header: `Authorization: Bearer sk_test_xxx` (for API key auth)

#### Workflow Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/workflows` | List all workflows |
| POST | `/api/v1/workflows` | Create workflow |
| GET | `/api/v1/workflows/:id` | Get workflow by ID |
| PUT | `/api/v1/workflows/:id` | Update workflow |
| DELETE | `/api/v1/workflows/:id` | Delete workflow |
| POST | `/api/v1/workflows/:id/activate` | Activate workflow |
| POST | `/api/v1/workflows/:id/archive` | Archive workflow |
| POST | `/api/v1/workflows/:slug/verify` | Execute verification |

#### Provider Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/providers` | List provider catalog |
| GET | `/api/v1/providers/:code` | Get provider details |
| GET | `/api/v1/providers/:code/check-types` | Get check types |
| GET | `/api/v1/providers/:code/check-types/:type/fields` | Get rule fields |

#### Tenant Provider Endpoints (BYOK)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/tenant/providers` | List available providers |
| GET | `/api/v1/tenant/providers/configured` | List configured providers |
| POST | `/api/v1/tenant/providers/:code/configure` | Save credentials |
| POST | `/api/v1/tenant/providers/:code/test` | Test connection |
| DELETE | `/api/v1/tenant/providers/:code` | Remove configuration |

#### Form Flow Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/form-flows` | List form flows |
| POST | `/api/v1/form-flows` | Create form flow |
| GET | `/api/v1/form-flows/:id` | Get form flow |
| PUT | `/api/v1/form-flows/:id` | Update form flow |
| DELETE | `/api/v1/form-flows/:id` | Delete form flow |
| POST | `/api/v1/form-flows/:id/publish` | Publish form flow |
| POST | `/api/v1/form-flows/:id/unpublish` | Unpublish form flow |
| POST | `/api/v1/form-flows/:id/duplicate` | Duplicate form flow |
| GET | `/api/v1/form-flows/:id/submissions` | List submissions for flow |
| POST | `/api/v1/form-flows/:id/submissions` | Create submission |
| GET | `/api/v1/form-flows/submissions/all` | List all submissions |
| GET | `/api/v1/form-flows/submissions/:id` | Get submission detail |
| POST | `/api/v1/form-flows/submissions/:id/sections/:sectionId` | Submit section |
| GET | `/api/v1/form-flows/public/by-slug/:slug` | Public: get form by slug |

#### Auth Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/v1/auth/login` | Login with email/password |
| POST | `/api/v1/auth/register` | Register user + tenant |
| POST | `/api/v1/auth/refresh` | Refresh JWT token |
| POST | `/api/v1/auth/logout` | Logout |
| GET | `/api/v1/auth/me` | Get current user profile |
| POST | `/api/v1/auth/forgot-password` | Request password reset |
| POST | `/api/v1/auth/reset-password` | Reset password with token |

#### Admin Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/admin/providers` | List all providers (admin) |
| POST | `/api/v1/admin/providers` | Create provider |
| PUT | `/api/v1/admin/providers/:code` | Update provider |
| DELETE | `/api/v1/admin/providers/:code` | Delete provider |
| POST | `/api/v1/admin/providers/:code/check-types` | Add check type |
| PUT | `/api/v1/admin/providers/:code/check-types/:type` | Update check type |
| POST | `/api/v1/admin/documentation/parse` | Parse OpenAPI spec |

### Request/Response Examples

#### Create Workflow
```bash
curl -X POST http://localhost:3000/api/v1/workflows \
  -H "x-tenant-id: 00000000-0000-0000-0000-000000000001" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Saudi KYB Verification",
    "description": "Verify Saudi commercial registration",
    "endpointSlug": "saudi_kyb",
    "status": "draft",
    "definition": {
      "version": 2,
      "steps": [{
        "id": "step-1",
        "name": "CR Lookup",
        "providerCode": "wathiq",
        "checkType": "cr_lookup",
        "required": true,
        "timeout": 30000,
        "rules": [{
          "id": "rule-1",
          "name": "Active CR Check",
          "priority": 1,
          "conditions": {
            "logic": "AND",
            "conditions": [{
              "field": "status.name",
              "operator": "equals",
              "value": "Active"
            }]
          },
          "action": {
            "decision": "continue",
            "reason": "CR is active"
          }
        }],
        "defaultAction": {
          "decision": "review",
          "reason": "Manual review required"
        }
      }]
    }
  }'
```

#### Execute Verification
```bash
curl -X POST http://localhost:3000/api/v1/workflows/saudi_kyb/verify \
  -H "Authorization: Bearer sk_test_xxx" \
  -H "Content-Type: application/json" \
  -d '{
    "subject": {
      "crNumber": "7013995753",
      "language": "en"
    }
  }'
```

---

## 🔧 TECHNICAL DETAILS

### Environment Variables (.env)
```bash
# Database
DATABASE_URL="postgresql://salis:password@localhost:5432/salis_db"
POSTGRES_USER=salis
POSTGRES_PASSWORD=password
POSTGRES_DB=salis_db

# Services
API_GATEWAY_PORT=3000
WORKFLOW_SERVICE_PORT=3002
ORCHESTRATOR_PORT=3003
DECISION_ENGINE_PORT=3004
IDENTITY_SERVICE_PORT=3005
FORM_FLOW_SERVICE_PORT=3006
PROVIDER_GATEWAY_PORT=3011
MOCK_PROVIDER_PORT=3020

# Service URLs (for inter-service communication)
WORKFLOW_SERVICE_URL=http://localhost:3002
ORCHESTRATOR_URL=http://localhost:3003
PROVIDER_GATEWAY_URL=http://localhost:3011
FORM_FLOW_SERVICE_URL=http://localhost:3006
IDENTITY_SERVICE_URL=http://localhost:3005

# Frontend
NEXT_PUBLIC_API_URL=http://localhost:3000/api

# Vault (optional in dev)
VAULT_ADDR=http://localhost:8200
VAULT_TOKEN=dev-token

# Platform secrets encryption key
PLATFORM_SECRET_KEY=your-32-char-secret-key-here
```

### Service Dependencies

```
API Gateway (3000) — centralized CORS, helmet, proxy
├── Workflow Service (3002)    - workflow CRUD, tenant lookup
├── Form Flow Service (3006)   - form flows, submissions, execution
├── Provider Gateway (3011)    - provider catalog, BYOK
├── Identity Service (3005)    - auth (JWT login/register/refresh)
├── Orchestrator (3003)        - verification execution
└── Local controllers          - verify, api-keys, apply, forms

Form Flow Service (3006)
├── Pipeline execution → Provider Gateway (3011)
├── Workflow triggers → Orchestrator (3003)
└── Decision rules → built-in evaluation

Orchestrator (3003)
└── Provider Gateway (3011) - for provider API calls

Provider Gateway (3011)
├── PostgreSQL - for provider catalog
├── Vault - for credential storage
└── External APIs / Mock Providers (3020)

Note: Downstream services do NOT set CORS headers.
      All CORS is handled centrally by the API Gateway.
```

### Workflow Definition V2 Schema
```typescript
interface WorkflowDefinitionV2 {
  version: 2;
  steps: WorkflowStepV2[];
  finalRules?: StepRule[];
  settings?: {
    timeoutSeconds?: number;
    defaultDecision?: 'approved' | 'denied' | 'review';
  };
}

interface WorkflowStepV2 {
  id: string;
  name: string;
  providerCode: string;
  checkType: string;
  required: boolean;
  timeout: number;
  config?: Record<string, unknown>;
  rules: StepRule[];
  defaultAction?: StepDefaultAction;
  connector?: 'AND' | 'OR' | 'THEN';
}

interface StepRule {
  id: string;
  name: string;
  priority: number;
  conditions: ConditionGroup;
  action: StepRuleAction;
}

interface ConditionGroup {
  logic: 'AND' | 'OR';
  conditions: (RuleCondition | ConditionGroup)[];
}

interface RuleCondition {
  field: string;      // e.g., "status.name", "crCapital"
  operator: string;   // equals, not_equals, greater_than, etc.
  value: unknown;
}

interface StepRuleAction {
  decision: 'continue' | 'deny' | 'review';
  reason: string;
  stopProcessing?: boolean;
  riskScoreModifier?: number;
  createCase?: boolean;
  casePriority?: 'low' | 'normal' | 'high' | 'critical';
}
```

### Rule Evaluation Logic
```typescript
// In orchestrator-engine/src/services/rule-evaluator.ts

function evaluateCondition(condition: RuleCondition, data: any): boolean {
  const value = resolveFieldValue(data, condition.field);

  switch (condition.operator) {
    case 'equals': return value === condition.value;
    case 'not_equals': return value !== condition.value;
    case 'greater_than': return value > condition.value;
    case 'less_than': return value < condition.value;
    case 'contains': return String(value).includes(String(condition.value));
    case 'is_true': return value === true;
    case 'is_false': return value === false;
    case 'is_empty': return !value || value === '';
    case 'is_not_empty': return value && value !== '';
    default: return false;
  }
}

function resolveFieldValue(data: any, path: string): any {
  // Handle step.* prefix for system fields
  if (path.startsWith('step.')) {
    path = path.substring(5);
  }

  // Navigate nested paths
  const parts = path.split('.');
  let value = data;
  for (const part of parts) {
    if (value === null || value === undefined) return undefined;
    value = value[part];
  }
  return value;
}
```

---

## 🚀 STARTUP COMMANDS

### Full Stack Startup
```bash
# 1. Start infrastructure
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform
docker compose up -d postgres redis

# 2. Wait for DB to be ready
sleep 5

# 3. Start backend services (each in separate terminal or background)
cd apps/api-gateway && ./start-dev.sh &
cd services/workflow-service && ./start-dev.sh &
cd services/orchestrator-engine && ./start-dev.sh &
cd services/provider-gateway && ./start-dev.sh &

# 4. Start frontends
cd apps/customer-dashboard && pnpm dev &
cd apps/admin-dashboard && pnpm dev &
```

### Service-Specific Commands
```bash
# Rebuild a service
npx pnpm --filter @salis/provider-gateway build

# Run a service in watch mode
cd services/provider-gateway && npm run dev

# Reset database
npx prisma db push --force-reset

# View database
docker exec -it salis-postgres psql -U salis -d salis_db
```

---

## 🧪 TEST COMMANDS

### Provider Catalog
```bash
# List all providers
curl -s http://localhost:3011/api/v1/providers | jq '.data[] | {code, name}'

# Get Wathiq details
curl -s http://localhost:3011/api/v1/providers/wathiq | jq

# Get Wathiq check types
curl -s http://localhost:3011/api/v1/providers/wathiq/check-types | jq '.data[] | {code, name}'

# Get CR lookup rule fields
curl -s http://localhost:3011/api/v1/providers/wathiq/check-types/cr_lookup/fields | jq
```

### Workflow Operations
```bash
# List workflows
curl -s http://localhost:3000/api/v1/workflows \
  -H "x-tenant-id: 00000000-0000-0000-0000-000000000001" | jq

# Create workflow (see example above)

# Execute verification
curl -X POST http://localhost:3000/api/v1/workflows/saudi_kyb/verify \
  -H "Authorization: Bearer sk_test_xxx" \
  -H "Content-Type: application/json" \
  -d '{"subject":{"crNumber":"7013995753"}}'
```

### Database Queries
```bash
# Connect to database
docker exec -it salis-postgres psql -U salis -d salis_db

# List providers
SELECT code, name, is_active FROM public.provider_catalog;

# List check types
SELECT ct.code, ct.name, p.code as provider
FROM public.provider_check_types ct
JOIN public.provider_catalog p ON ct.provider_id = p.id;

# List tenants
SELECT id, name, slug FROM public.tenants;
```

---

## 🐛 KNOWN ISSUES

### 1. Prisma UUID Type Inference
**Severity:** Medium
**Location:** `services/provider-gateway/src/services/provider-config.service.ts`
**Description:** Prisma auto-detects UUID-like strings and casts them as UUID type, causing comparison errors with TEXT columns.
**Workaround:** Use `String()` wrapper on all ID variables from query results.
**Permanent Fix:** Change database columns from TEXT to UUID type.

### 2. Vault Connection Failures
**Severity:** Low (dev only)
**Location:** Provider Gateway startup
**Description:** Vault not running in local dev, falls back to encrypted local storage.
**Solution:** Start Vault or ignore warning in dev.

### 3. Stale Next.js Dev Server
**Severity:** Medium
**Description:** The Next.js dev server for customer-dashboard can become stale after long sessions, serving 404 for JS bundles. Manifests as "Loading organization..." stuck forever.
**Solution:** Kill the process, clean `.next` cache, and restart:
```bash
kill $(lsof -i :3001 -t)
rm -rf apps/customer-dashboard/.next
cd apps/customer-dashboard && ./node_modules/.bin/next dev -p 3001
```

## ✅ RESOLVED ISSUES

### CORS: Dashboard "Loading organization..." (Fixed Feb 17, 2026)
**Root cause:** API gateway proxied requests to downstream services via `http-proxy-middleware`. All 6 downstream services had `app.enableCors()` with no parameters, returning `Access-Control-Allow-Origin: *`. The proxy passed these headers through, and browsers rejected `*` + `credentials: true`. Additionally, helmet's `Cross-Origin-Resource-Policy: same-origin` blocked cross-origin API fetches.
**Fix (3 layers):**
1. `proxy.middleware.ts`: Strip all `access-control-*` headers from downstream responses
2. 6 downstream `main.ts` files: Removed `app.enableCors()` — CORS is gateway-only
3. `api-gateway/main.ts`: Moved `enableCors()` before `helmet()`, disabled CORP/COOP/COEP in helmet config

---

## 🗺️ PRODUCT ROADMAP

### Phase 1: Engine Perfection (Current) ✅
**Goal:** Rock-solid orchestration layer that executes workflows reliably

| Milestone | Status | Notes |
|-----------|--------|-------|
| V2 Workflow Schema | ✅ Complete | Steps with embedded rules |
| Rule Evaluation Engine | ✅ Complete | AND/OR logic, risk scores |
| BYOK Credentials | ✅ Complete | Vault-encrypted storage |
| Provider Gateway | ✅ Complete | ConfigurableAdapter |
| E2E Testing Suite | ✅ Complete | 16/16 tests passing |
| Platform Startup Script | ✅ Complete | `scripts/start-platform.sh` |
| Admin Dashboard Enhancements | ✅ Complete | Stats + Audit pages |

### Phase 2: Input/Output Validation ✅
**Goal:** Ensure workflow step inputs/outputs are well-defined for form generation

| Milestone | Status | Notes |
|-----------|--------|-------|
| Input field schema per check type | ✅ Complete | `input_fields` JSONB with validation rules |
| Output field mapping | ✅ Complete | `output_fields` + `rule_fields` in check types |
| Validation rules on inputs | ✅ Complete | Required, format, min/max in seed data |
| Mock response generation | ✅ Complete | `mock_wathiq` provider with 5 check types |
| DynamicFormRenderer component | ✅ Complete | Full form rendering with validation |
| BYOK with Vault encryption | ✅ Complete | AES-256-GCM envelope encryption |

### Phase 3: Salis Apply - Forms (Current)
**Goal:** Generate embeddable application forms from workflow definitions

**Location:** Customer Dashboard → "Forms" tab (dedicated section for Salis Apply)

| Milestone | Status | Notes |
|-----------|--------|-------|
| Forms tab in customer dashboard | ✅ Complete | Dedicated section for form management |
| Form Flow Builder | ✅ Complete | Multi-stage conditional form builder |
| **Unified Verification UX** | ✅ Complete | All 7 onComplete types exposed, conflict detection, verification badges |
| Public form rendering | ✅ Complete | FormFlowRenderer at /f/:slug |
| Form submission execution | ✅ Complete | ExecutorService with pipeline chaining + decision rules |
| Submissions Dashboard | ✅ Complete | View all submissions with filters |
| Submission Detail Page | ✅ Complete | View individual submission data |
| Embed Code Generator | ✅ Complete | Direct link, iframe, SDK snippets |
| Embeddable SDK | ✅ Complete | `@salis/embed-sdk` package for modal overlays |
| iframe embed option | ✅ Complete | Copy-paste iframe code |
| Public form submission endpoint | ✅ Complete | POST /api/v1/form-flows/submissions |
| **Centralized CORS** | ✅ Complete | API gateway handles all CORS, downstream services stripped |
| Webhook notifications | ⏳ Pending | Real-time verification updates |
| White-label branding | ⏳ Pending | Tenant customization |

### Phase 4: Enterprise Features (Vision)
**Goal:** Production-ready for enterprise deployments

| Milestone | Status | Notes |
|-----------|--------|-------|
| SSO integration | ⏳ Vision | SAML, OAuth |
| Compliance reporting | ⏳ Vision | Audit trails, exports |
| SLA monitoring | ⏳ Vision | Provider uptime tracking |
| Multi-region deployment | ⏳ Vision | Data residency |

---

## 📋 IMMEDIATE NEXT STEPS

### Completed Sessions ✅
- [x] Complete E2E testing suite (16/16 passing)
- [x] Create platform startup script
- [x] Add Platform Stats page to Admin Dashboard
- [x] Add Audit Logs page to Admin Dashboard
- [x] Align MASTER_PLAN.md with "Saudi Grid" vision
- [x] Input fields schema with validation rules
- [x] Output field mapping (rule_fields + output_fields)
- [x] DynamicFormRenderer component
- [x] Mock provider setup (mock_wathiq with 5 check types)
- [x] BYOK credentials with Vault encryption
- [x] Submissions Dashboard - view all form flow submissions
- [x] Submission Detail Page - view individual submission data
- [x] Embed Code Generator - direct link, iframe, SDK snippets
- [x] Embed SDK package - `@salis/embed-sdk` for modal overlays
- [x] **Unified Verification UX** - all 7 onComplete types in form builder (Feb 17)
- [x] **CORS architecture fix** - centralized CORS in API gateway, stripped from all downstream services (Feb 17)
- [x] **Master Plan update** - added new services, architecture, file maps (Feb 17)

### Current Focus: Phase 3 - Remaining Items
**Location:** Customer Dashboard → "Forms" tab

1. [ ] Add webhook notifications for verification results
2. [ ] Implement white-label branding options
3. [ ] Visual polish for form builder (drag-and-drop section reordering)
4. [ ] Form flow analytics (conversion rates, drop-off points)

---

## 📚 APPENDIX: TypeScript Interfaces

### Provider Types
```typescript
interface ProviderCatalogEntry {
  id: string;
  code: string;
  name: string;
  category: string;
  description?: string;
  logoUrl?: string;
  documentationUrl?: string;
  isActive: boolean;
  credentialSchema: Record<string, CredentialField>;
  checkTypes: CheckType[];
}

interface CredentialField {
  type: 'string' | 'password';
  label: string;
  required: boolean;
  secret?: boolean;
  placeholder?: string;
  helpText?: string;
}

interface CheckType {
  id: string;
  code: string;
  name: string;
  description?: string;
  ruleFields: RuleField[];
  inputFields: InputField[];
  sampleResponse?: Record<string, unknown>;
  isActive: boolean;
}

interface RuleField {
  path: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'array';
  description?: string;
}

interface InputField {
  name: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'checkbox';
  required: boolean;
  placeholder?: string;
  helpText?: string;
  options?: Array<{ value: string; label: string }>;
}
```

### Execution Types
```typescript
interface VerificationRequest {
  subject: Record<string, unknown>;
  options?: {
    dryRun?: boolean;
    timeout?: number;
  };
}

interface VerificationResult {
  id: string;
  status: 'completed' | 'failed' | 'partial';
  decision: 'approved' | 'denied' | 'review';
  riskScore?: number;
  executionTime: number;
  steps: StepResult[];
}

interface StepResult {
  stepId: string;
  stepName: string;
  provider: string;
  checkType: string;
  status: 'success' | 'error' | 'skipped';
  duration: number;
  response?: Record<string, unknown>;
  error?: string;
  rulesEvaluated: RuleEvaluationResult[];
  decision?: 'continue' | 'deny' | 'review';
  reason?: string;
}

interface RuleEvaluationResult {
  ruleName: string;
  matched: boolean;
  decision?: string;
  reason?: string;
}
```

---

## 📝 CHANGELOG

### February 17, 2026
- **Unified Verification UX (Form Builder):** Exposed all 7 `FormFlowOnCompleteType` values in the form builder UI
  - `SectionSettingsPanel.tsx`: Renamed "Workflow" tab to "Action" tab with grouped onComplete types (Verification / Navigation / Terminal), conditional sub-UI per type, pipeline outcome branches
  - `SectionNode.tsx`: Colored verification badges — Workflow (purple), Pipeline (blue), Rules (amber), Auto-verify (amber)
  - `FlowCanvas.tsx`: Threaded pipelines/decisionRules props, added outcome branch lines
  - `FormFlowBuilder.tsx`: 5-type conflict detection with collapsible warning banner and "Fix →" links
  - `PipelineBuilder.tsx`: Per-pipeline section usage tracking, context banners
  - `DecisionRulesBuilder.tsx`: Available data paths from pipelines, dependency warnings
  - `UnifiedFlowDiagram.tsx`: Type-aware connections, auto-execute indicators, approve/deny/review legend
- **CORS Fix (Dashboard not loading):** Fixed "Loading organization..." caused by downstream CORS headers leaking through proxy
  - `proxy.middleware.ts`: Strip all `access-control-*` headers from proxied responses
  - `api-gateway/main.ts`: Reordered `enableCors()` before `helmet()`, disabled CORP/COOP/COEP
  - Removed `app.enableCors()` from all 6 downstream services (workflow, form-flow, orchestrator, identity, provider-gateway, decision-engine)
- **Architecture:** Updated master plan with Form Flow Service (3006), Identity Service (3005), Decision Engine (3004), Mock Providers (3020), embed-sdk package, and worktree structure

### February 5, 2026
- **Phase 2 Complete:** Marked Input/Output Validation phase as complete
- **Verified Implementations:** Confirmed input_fields schema, output_fields mapping, validation rules, mock providers all working
- **DynamicFormRenderer:** Verified form rendering component exists with full validation support
- **BYOK Verified:** Confirmed Vault encryption with AES-256-GCM envelope encryption
- **Phase 3 Progress:** Major Forms feature implementation
  - Added Submissions Dashboard (`/forms/submissions`) with filtering
  - Added Submission Detail Page (`/forms/submissions/[id]`)
  - Added Embed Code Generator (`/forms/flows/[id]/embed`) with direct link, iframe, SDK options
  - Created `@salis/embed-sdk` package for modal overlay embeds
  - Added backend endpoints: `GET /form-flows/submissions/all`, `GET /form-flows/submissions/:id`
  - Fixed form flow URLs (changed from `/ff/` to `/f/`)

### January 31, 2026
- **Strategic Vision Update:** Added "Salis = Grid for Saudi Arabia" positioning
- **Salis Apply:** Documented Dynamic Application Forms as the end-game goal
- **Roadmap:** Added 4-phase product roadmap (Engine → Validation → Forms → Enterprise)
- **E2E Testing:** Created comprehensive test suite (16/16 tests passing)
- **Platform Scripts:** Added `scripts/start-platform.sh` for unified startup
- **Admin Dashboard:** Added Platform Stats and Audit Logs pages
- **Updated Status:** Marked Phase 1 (Engine Perfection) as complete

### January 30, 2026
- Created comprehensive master plan document
- Added all 9 hard rules
- Documented complete file structure
- Added database schema details
- Added API reference with examples
- Added technical implementation details
- Documented known issues and workarounds
- Created Wathiq provider from YAML
- Added cr_lookup check type for Wathiq
- Identified Prisma UUID/TEXT type mismatch issue

---

*This document is the single source of truth for the Salis Platform project. Update it after every change.*

**Remember:** Every workflow step's `inputFields` will eventually become form fields in Salis Apply. Design with this in mind.
