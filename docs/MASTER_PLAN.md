# SALIS VERIFICATION PLATFORM - MASTER PLAN

## Executive Summary

**Salis** is an enterprise-grade identity verification and fraud prevention orchestration platform for financial institutions. The key differentiator is **BYOK (Bring Your Own Keys)** - customers can use their existing provider contracts while Salis orchestrates the workflows.

### Key Differentiators vs Competitors (Grid)

| Feature | Grid | Salis |
|---------|------|-------|
| Pre-integrated providers | ✓ | ✓ |
| BYOK (Bring Your Own Keys) | ✗ | ✓ |
| Customer-owned provider configs | ✗ | ✓ |
| Hybrid model (Salis + customer providers) | ✗ | ✓ |
| White-label capability | Limited | Full |

---

## Architecture Overview

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     PRESENTATION LAYER                       │
│  Admin Dashboard │ Customer Dashboard │ Public API (REST)    │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│                     API GATEWAY LAYER                        │
│  Rate Limiter │ Auth/JWT │ Validator │ Tenant Context        │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│                       SERVICE LAYER                          │
│ Workflow │ Decision │ Provider │ Case │ Identity │ Vault    │
│ Service  │ Engine   │ Gateway  │ Mgmt │ Service  │ Service  │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│                        DATA LAYER                            │
│ PostgreSQL │ Redis │ Vault │ Elasticsearch │ S3/MinIO       │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│                    EXTERNAL PROVIDERS                        │
│ Equifax │ Experian │ TransUnion │ Veriff │ OFAC │ etc.      │
└─────────────────────────────────────────────────────────────┘
```

### Technology Stack

| Layer | Technology |
|-------|------------|
| **Frontend** | Next.js 14+ (App Router), React Flow, Zustand, TanStack Query |
| **Backend** | Node.js + NestJS 10.3, TypeScript 5.3 |
| **Database** | PostgreSQL 16+, Prisma ORM |
| **Cache/Queue** | Redis 7+, BullMQ |
| **Search** | Elasticsearch 8 |
| **Secrets** | HashiCorp Vault 1.15 |
| **Storage** | S3/MinIO |
| **Build** | Turborepo monorepo, pnpm 8.12 |

---

## Multi-Tenancy Architecture

**Model:** Single database, schema-per-tenant isolation

```
PostgreSQL
├── public (shared platform data)
│   ├── tenants
│   ├── provider_catalog
│   └── admin_users
├── tenant_abc123 (Tenant A's data)
│   ├── users
│   ├── provider_configs
│   ├── workflows
│   ├── verifications
│   └── cases
└── tenant_def456 (Tenant B's data)
    └── ... (same structure)
```

---

## Security Architecture

### BYOK (Bring Your Own Keys) Flow

Envelope encryption with HashiCorp Vault:

1. Customer submits API credentials via dashboard
2. Vault Service retrieves tenant's Key Encryption Key (KEK)
3. Generates per-secret Data Encryption Key (DEK)
4. Encrypts credentials with DEK (AES-256-GCM)
5. Encrypts DEK with KEK (envelope encryption)
6. Stores at `/secrets/tenants/{tenant_id}/providers/{provider_id}`
7. Decrypted only at execution time
8. **Salis admins cannot access customer credentials by default**

### Role-Based Access Control

**Salis Admin Roles:**
- `super_admin` - Everything (break-glass only)
- `platform_admin` - Manage tenants, view aggregated metrics
- `support_engineer` - View tenant configs (not secrets)
- `billing_admin` - Manage subscriptions, view usage
- `security_auditor` - Read-only access to audit logs

**Tenant Roles:**
- `tenant_owner` - Full access to tenant resources
- `tenant_admin` - Manage users, workflows, settings
- `compliance_officer` - Manage cases, view all verifications
- `operations_user` - Run verifications, manage assigned cases
- `developer` - API access, sandbox, webhook config
- `viewer` - Read-only dashboard access

---

## Implementation Roadmap

### Total Timeline: ~8 months (33 weeks)

| Phase | Description | Duration | Weeks |
|-------|-------------|----------|-------|
| **Phase 0** | Project Setup & Infrastructure | 2-3 weeks | 1-3 |
| **Phase 1** | Core Platform (Auth, Multi-tenancy, Vault) | 4-5 weeks | 4-8 |
| **Phase 2** | Provider Integration Layer + BYOK | 4-5 weeks | 9-13 |
| **Phase 3** | Orchestration Engine + Visual Workflow Builder | 4-5 weeks | 14-18 |
| **Phase 4** | Decision Engine + Rule Builder | 3-4 weeks | 19-22 |
| **Phase 5** | Case Management System | 3-4 weeks | 23-26 |
| **Phase 6** | Public API, SDKs & Webhooks | 2-3 weeks | 27-29 |
| **Phase 7** | Analytics, Security Hardening & Polish | 3-4 weeks | 30-33 |

---

### Phase 0: Project Setup & Infrastructure (Weeks 1-3)

**Objective:** Establish the development foundation and infrastructure.

- [x] Monorepo setup with Turborepo
- [x] Docker Compose for local development
- [ ] CI/CD pipeline (GitHub Actions)
- [ ] Infrastructure as Code (Terraform)
- [ ] Monitoring & Observability (Prometheus, Grafana)

**Deliverables:**
- Monorepo with all service stubs
- Local development running with `docker-compose up`
- CI/CD pipeline deploying to staging
- Base infrastructure provisioned

---

### Phase 1: Core Platform Layer (Weeks 4-8)

**Objective:** Build the foundational services that everything depends on.

**Week 4-5: Identity & Authentication**
- [x] Identity Service structure
- [x] User model & CRUD
- [x] Password hashing (Argon2)
- [x] JWT generation & validation
- [ ] Refresh token rotation
- [ ] MFA (TOTP) implementation
- [ ] Session management (Redis)
- [ ] Password reset flow
- [ ] Email verification

**Week 6-7: Multi-Tenancy & Vault**
- [x] Tenant schema provisioning
- [x] Vault integration
- [x] Tenant KEK management
- [x] Envelope encryption implementation
- [ ] Tenant settings management
- [ ] Row-Level Security policies

**Week 8: Audit & Logging**
- [ ] Audit Service
- [ ] Elasticsearch integration
- [ ] PII masking in logs
- [ ] Admin Dashboard v0.1

**Deliverables:**
- User authentication working (login, logout, MFA)
- Multi-tenant schema isolation working
- Vault integration for secret storage
- Audit logging capturing all operations
- Admin can create and manage tenants

---

### Phase 2: Provider Integration Layer (Weeks 9-13)

**Objective:** Build the provider gateway with adapter pattern and BYOK support.

**Week 9-10: Provider Gateway Foundation**
- [x] Adapter interface definition
- [x] Adapter factory pattern
- [x] Request/Response normalization
- [x] Equifax adapter (mock)
- [ ] Error handling & retries
- [ ] Circuit breaker pattern

**Week 11-12: Expand Adapters**
- [ ] Veriff Adapter (document/identity)
- [ ] OFAC Adapter (AML screening)
- [ ] Experian Adapter
- [ ] TransUnion Adapter
- [ ] Generic REST Adapter

**Week 13: Testing & Documentation**
- [ ] Adapter Testing Suite
- [ ] Sandbox mode with mock responses
- [ ] Customer Dashboard v0.1

**Deliverables:**
- Provider gateway with 5+ adapters
- BYOK credential flow working end-to-end
- Connection testing functionality
- Sandbox mode with mock responses

---

### Phase 3: Orchestration Engine (Weeks 14-18)

**Objective:** Build the workflow execution engine.

**Week 14-15: Workflow Engine Core**
- [ ] Workflow Service (CRUD, versioning)
- [ ] Workflow validation & compiler
- [ ] Orchestrator Engine (state machine)
- [ ] Step executor framework
- [ ] State persistence (Redis)
- [ ] Retry logic & timeout handling

**Week 16-17: Workflow Builder UI**
- [ ] React Flow integration
- [ ] Custom node components
- [ ] Property panels
- [ ] Input/Output mapping
- [ ] Test run with mock data

**Week 18: Integration & Testing**
- [ ] End-to-End flow testing
- [ ] Parallel execution
- [ ] Conditional branching
- [ ] Error scenarios

**Deliverables:**
- Visual workflow builder functional
- Workflows can be created, saved, versioned
- Orchestrator executes workflows correctly
- API endpoint to trigger verification

---

### Phase 4: Decision Engine (Weeks 19-22)

**Objective:** Build automated decisioning with configurable rules.

**Week 19-20: Decision Engine Core**
- [ ] Rule evaluation engine
- [ ] AND/OR/NOT operators
- [ ] Field path resolution (JSONPath)
- [ ] Comparison operators
- [ ] Risk score calculation
- [ ] Rule CRUD & versioning

**Week 21-22: Rule Builder UI**
- [ ] Condition builder (drag & drop)
- [ ] Nested conditions (AND/OR groups)
- [ ] Field picker from provider responses
- [ ] Rule testing interface

**Deliverables:**
- Decision engine evaluates rules correctly
- Rule builder UI functional
- Risk score calculation working
- Rules can be tested with sample data

---

### Phase 5: Case Management (Weeks 23-26)

**Objective:** Build manual review workflow for flagged verifications.

- [ ] Case Service (CRUD, assignment, SLA tracking)
- [ ] Auto-case creation from decision engine
- [ ] Case comments and attachments (S3)
- [ ] Notification System (email & in-app)
- [ ] Case management UI

**Deliverables:**
- Cases automatically created for review-required decisions
- Full case history and audit trail
- SLA tracking and alerts

---

### Phase 6: API & Webhooks (Weeks 27-29)

**Objective:** Complete external integration capabilities.

- [ ] Public REST API (single endpoint for verification)
- [ ] API Key management (sandbox vs production)
- [ ] SDKs for TypeScript/JavaScript and Python
- [ ] OpenAPI documentation
- [ ] Webhook Service with reliable delivery
- [ ] HMAC signing for webhooks

**Deliverables:**
- Public API documented and functional
- API keys with sandbox/production separation
- Webhooks with reliable delivery

---

### Phase 7: Analytics & Polish (Weeks 30-33)

**Objective:** Add analytics, reporting, and production readiness.

- [ ] Analytics dashboards
- [ ] Automated reports
- [ ] Security audit & penetration testing
- [ ] Performance optimization
- [ ] Load testing (1000+ RPS)
- [ ] Documentation complete

---

## Supported Providers

| Provider | Category | Operations |
|----------|----------|------------|
| **Equifax** | Credit Bureau | Credit Report, Identity Check, KYC |
| **Experian** | Credit Bureau | Credit Report, Business Report |
| **TransUnion** | Credit Bureau | Credit Report |
| **Veriff** | Identity | Document Verification, Face Match |
| **OFAC** | AML | Sanctions Screening, PEP Check |
| **Fingerprint** | Device | Device Fingerprinting |
| **MoneyThumb** | Financial | Bank Statement Analysis |
| **Resistant AI** | Fraud | Document Fraud Detection |
| **Generic REST** | Custom | Any REST API |

---

## Infrastructure Costs (Monthly Estimate)

| Component | Staging | Production |
|-----------|---------|------------|
| Kubernetes | $150 | $800 |
| PostgreSQL | $50 | $400 |
| Redis | $30 | $150 |
| Elasticsearch | $100 | $500 |
| Vault | $50 | $200 |
| Storage | $20 | $100 |
| Load Balancer | $20 | $50 |
| Monitoring | $0 | $500 |
| **Total** | **~$470** | **~$2,800** |

---

## Team Composition (Recommended)

| Role | Count | Focus |
|------|-------|-------|
| Tech Lead | 1 | Architecture, code review |
| Backend Engineer | 2 | Services, API, integrations |
| Frontend Engineer | 2 | Dashboards, workflow builder |
| DevOps/SRE | 1 | Infrastructure, CI/CD |
| QA Engineer | 1 | Testing, automation |
| Product Manager | 1 | Requirements, prioritization |

---

## Current Implementation Status

**Last Updated:** February 2025 | **Overall Production Readiness: ~65-70%**

### ✅ Completed
- Monorepo structure with Turborepo
- Docker Compose (PostgreSQL, Redis, Vault, Elasticsearch, MinIO, MailHog)
- API Gateway with middleware (rate limiting, CORS, Helmet, validation)
- Identity Service with JWT auth, refresh tokens, Argon2 password hashing
- Provider Gateway with adapter pattern + ConfigurableAdapter
- BYOK credential encryption in Vault (envelope encryption, AES-256-GCM)
- Multi-tenant database context switching with schema isolation
- Shared types package (Zod schemas)
- Orchestrator Engine (V1 + V2 execution, step-level rules, short-circuit)
- Decision Engine (16 operators, AND/OR/NOT logic, risk scoring)
- Workflow Builder UI with rule builder (Simple + Advanced modes)
- Test Panel for workflow testing
- Customer Dashboard (Next.js) - fully functional
- Forms Service (CRUD, public rendering, workflow binding)
- Form Builder UI (3-panel editor, drag-drop, visibility rules)
- Public API with API key management (sk_live_, sk_test_)
- Mock Wathiq provider for testing

### 🔲 In Progress
- Form Flows (backend done, UI skeleton ~100 lines)
- Form Flow Executor (stub implementation)
- Form submissions persistence (migration issue)
- Admin Dashboard (basic structure, stats page is stub)

### 🔲 Not Started
- MFA/TOTP implementation (fields exist, no logic)
- Password reset flow
- Email verification
- Token blacklist/logout revocation
- Case Management (entire feature)
- Webhooks (entire feature)
- Analytics dashboards
- Circuit breaker pattern
- RBAC enforcement at endpoint level
- OpenAPI/Swagger documentation
- CI/CD pipeline
- Additional provider adapters (Veriff, OFAC, Experian)

---

## Key Files

| Component | Path |
|-----------|------|
| Technical Blueprint | `docs/BLUEPRINT.md` |
| Master Plan | `docs/MASTER_PLAN.md` |
| Docker Compose | `docker-compose.yml` |
| Environment config | `.env.example` |
| Database init | `infrastructure/docker/init-db.sql` |
| API Gateway | `apps/api-gateway/src/` |
| Identity Service | `services/identity-service/src/` |
| Provider Gateway | `services/provider-gateway/src/` |
| Orchestrator Engine | `services/orchestrator-engine/src/` |
| Decision Engine | `services/decision-engine/src/` |
| Customer Dashboard | `apps/customer-dashboard/` |

---

*Document Version: 1.0*
*Last Updated: January 2025*
