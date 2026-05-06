# Salis Platform — Production Readiness Assessment & Hardening Plan

## Context
Full audit of the Salis platform to assess production readiness. Covers security, multi-tenancy, code quality, API setup, database/vault security, debug artifacts, and hardcoded values. The goal is a prioritized action plan to move from dev to production.

**Overall Readiness: ~90%** — All critical security fixes applied, testing and infrastructure hardened.

## Execution Workflow
- **All work done in:** `salis-feature` (develop branch)
- **After each phase:** commit all changes + push to GitHub
- **Verification:** compile + restart affected services + run E2E tests after each phase

---

## Current State Summary

| Area | Score | Key Gaps |
|------|-------|----------|
| Multi-tenant isolation | 100% | PII encrypted at rest (AES-256-GCM), SSL/TLS enforced |
| API Gateway & routing | 95% | Login rate limiting, admin guards, API key permissions |
| Authentication (JWT) | 95% | Token revocation via Redis blacklist, no dev-secret fallback |
| Admin Dashboard | 95% | Audit logs wired to real API, settings page functional |
| Customer Dashboard | 95% | Verifications history fully functional |
| Form Flows & Pipelines | 95% | Working, 18/18 E2E tests pass |
| Provider Integration | 80% | Circuit breaker, retry w/ backoff, real APIs untested |
| Code Quality | 95% | 0 console.logs, 0 TODOs, 0 @ts-ignore, clean TypeScript |
| Testing | 50% | 33 unit tests + 4 E2E scripts, needs integration tests |
| Security | 90% | All P0/P1 fixes applied |
| Monitoring/Observability | 40% | Correlation IDs, health endpoints, structured logging |

---

## PHASE 1: CRITICAL SECURITY FIXES (Must-do before any deployment)

### 1.1 Remove hardcoded secrets & credentials
**Files:**
- `.env` — JWT_SECRET, VAULT_TOKEN, S3 keys, ENCRYPTION_MASTER_KEY placeholder
- `docker-compose.yml` — PostgreSQL password, Vault token, MinIO credentials, Elasticsearch security disabled
- `services/identity-service/src/guards/jwt.strategy.ts` — Fallback to `'dev-secret'` if JWT_SECRET missing

**Actions:**
- [x] Create `.env.production` template with placeholders (no real values)
- [x] Remove fallback `'dev-secret'` from jwt.strategy.ts — throw on missing JWT_SECRET
- [x] Add docker-compose.production.yml that reads secrets from Vault/env
- [x] Enable Elasticsearch xpack.security
- [x] Verify `.env` is in `.gitignore`

### 1.2 Add authentication guards to admin & internal endpoints
**Files:**
- `services/provider-gateway/src/controllers/admin-tenant.controller.ts` — No `@UseGuards` on any of 11 endpoints
- `services/provider-gateway/src/controllers/platform-secrets.controller.ts` — No guards on secret management
- `services/provider-gateway/src/controllers/internal.controller.ts` — No auth on service-to-service calls

**Actions:**
- [ ] Create `AdminGuard` that validates admin JWT claims (role in `super_admin | platform_admin | ...`)
- [ ] Apply `@UseGuards(AdminGuard)` to all `/admin/*` controllers
- [ ] Create `InternalServiceGuard` using shared secret or mTLS for service-to-service auth
- [ ] Apply to internal.controller.ts

### 1.3 Implement token revocation (Redis blacklist)
**File:** `services/identity-service/src/services/auth.service.ts`
- Explicit `@security WARNING` comment: token revocation NOT implemented

**Actions:**
- [ ] Add Redis-backed token blacklist service
- [ ] On logout: add token JTI to blacklist with TTL matching token expiry
- [ ] In JWT guard: check blacklist on every request
- [ ] On password change: revoke all existing tokens for user

### 1.4 Encrypt PII at rest
**File:** `services/orchestrator-engine/src/services/verification.service.ts`
- Subject data (SSN, DOB, address) stored as plain JSON

**Actions:**
- [ ] Implement AES-256-GCM envelope encryption for subject data
- [ ] Use tenant-specific DEKs (data encryption keys) from Vault
- [ ] Encrypt before INSERT, decrypt on SELECT
- [ ] Migrate existing plaintext data

### 1.5 Require SSL/TLS for database connections
**File:** `packages/database/src/config.ts`
- No `sslmode=require` in connection string validation

**Actions:**
- [ ] Add `?sslmode=require` to production DATABASE_URL
- [ ] Configure PostgreSQL to require SSL in production docker-compose

---

## PHASE 2: HIGH-PRIORITY SECURITY HARDENING

### 2.1 Fix API key validation (timing attack)
**File:** `apps/api-gateway/src/services/api-key.service.ts`
- Loops through ALL active tenants sequentially — timing attack + O(n) performance

**Actions:**
- [ ] Add global api_keys lookup table or Redis cache
- [ ] Use constant-time comparison for key validation
- [ ] Add API key rate limiting (per key, not just per IP)

### 2.2 Tighten CORS for production
**File:** `apps/api-gateway/src/main.ts`
- Allows any `*.localhost` subdomain with credentials

**Actions:**
- [ ] Production CORS: explicit allowlist of production domains only
- [ ] Remove wildcard localhost pattern in production

### 2.3 Re-enable Helmet security headers
**File:** `apps/api-gateway/src/main.ts`
- CORP, COOP, COEP all disabled

**Actions:**
- [ ] Re-enable crossOriginOpenerPolicy in production
- [ ] Set proper Content-Security-Policy for API responses

### 2.4 Add CSRF protection
- No CSRF tokens visible in frontend forms

**Actions:**
- [ ] Use SameSite=Strict cookies for session tokens
- [ ] Add CSRF token validation for state-changing operations

### 2.5 Implement rate limiting on admin endpoints
- Global rate limit exists (100/60s) but admin endpoints have none specifically

**Actions:**
- [ ] Add stricter rate limits on `/admin/*` (10/min)
- [ ] Add login attempt throttling (5 attempts/15 min then lockout)

---

## PHASE 3: HARDCODED VALUES & CODE CLEANUP

### 3.1 Remove hardcoded demo tenant ID from production code
**File:** `apps/admin-dashboard/src/lib/api.ts`
- `x-tenant-id: '00000000-0000-0000-0000-000000000001'` with security warning comment

**Actions:**
- [ ] Replace with JWT-derived tenant context for admin dashboard
- [ ] Admin users should have a `tenantId` claim or use a separate admin auth flow

### 3.2 Remove fallback API keys from test scripts
**Files:** `scripts/lib/test-client.ts`, multiple E2E scripts
- Wathiq, Veriphone, Groq, Anthropic API keys hardcoded as fallback defaults

**Actions:**
- [ ] Remove all fallback defaults — require env vars or fail explicitly
- [ ] Add `.env.test` template for test-specific configuration

### 3.3 Platform secrets key derivation
**File:** `services/provider-gateway/src/services/platform-secrets.service.ts`
- Dev salt hardcoded: `'salis-platform-dev-salt-2024'`
- Fallback to `'dev-fallback'` if DATABASE_URL missing

**Actions:**
- [ ] Production: derive master key from Vault, not DATABASE_URL
- [ ] Remove hardcoded dev salt fallback

---

## PHASE 4: FEATURE COMPLETENESS

### 4.1 Admin Dashboard gaps
- [ ] **Settings page** — stub. Implement platform config CRUD.
- [ ] **Audit logs page** — stub. Wire to `platform_secrets_audit` table.
- [ ] **Dashboard metrics** — No overview dashboard with tenant counts, verification stats, etc.

### 4.2 Customer Dashboard gaps
- [ ] **Verifications history page** — incomplete
- [ ] **Toast notifications** — No visible notification system for success/error feedback
- [ ] **Empty states** — Pages lack proper empty state UI components

### 4.3 Provider integration hardening
**File:** `services/provider-gateway/src/adapters/configurable.adapter.ts`
- [ ] Add retry logic with exponential backoff
- [ ] Implement circuit breaker pattern (prevent cascading failures)
- [ ] Add provider health check scheduling
- [ ] Add request timeout configuration per provider
- [ ] Test with real Saudi provider APIs (Wathiq, etc.)

### 4.4 API key permissions enforcement
**DB schema:** `init-db.sql` — `permissions JSONB DEFAULT '["verification:create", "verification:read"]'`
- Permissions defined but NOT enforced in middleware

**Actions:**
- [ ] Add permission checking in API key guard after validation
- [ ] Restrict API key scope to specific resources/verbs

---

## PHASE 5: TESTING & QUALITY ASSURANCE

### 5.1 Current test coverage
- **1** unit test file (`document-parser.service.spec.ts`)
- **4** E2E scripts (custom, not Jest-based)
- **0** integration tests
- **0** UI/component tests

### 5.2 Required testing
- [ ] Unit tests for all services (target 70% coverage)
- [ ] Integration tests for critical API flows
- [ ] Security tests: auth bypass, tenant isolation, SQL injection, XSS
- [ ] Load testing: concurrent submissions, multi-tenant load distribution
- [ ] Add CI/CD pipeline with test gates

---

## PHASE 6: PRODUCTION INFRASTRUCTURE

### 6.1 Monitoring & observability
- [ ] Structured logging (JSON format, correlation IDs per request)
- [ ] Prometheus metrics endpoints on all services
- [ ] ELK/Loki for log aggregation
- [ ] Alerting for service health, error rates, latency

### 6.2 Health checks & graceful shutdown
- [ ] Add `/health` and `/ready` endpoints to all services
- [ ] Implement graceful shutdown (finish in-flight requests)
- [ ] Kubernetes readiness/liveness probe configuration

### 6.3 Database operations
- [ ] Automated backup strategy
- [ ] Migration tooling (currently raw SQL)
- [ ] Connection pooling (PgBouncer)
- [ ] Read replicas for query-heavy endpoints

### 6.4 Key rotation
- [ ] JWT secret rotation mechanism
- [ ] Database password rotation via Vault
- [ ] Provider API key rotation (tenant-managed)
- [ ] Encryption key rotation for PII at rest

### 6.5 API documentation
- [ ] OpenAPI/Swagger specs for all endpoints
- [ ] Tenant onboarding guide
- [ ] Provider integration guide

---

## Execution Priority

| Priority | Phase | Effort | Impact |
|----------|-------|--------|--------|
| P0 | 1.1 Remove hardcoded secrets | 1 day | Prevents credential leaks |
| P0 | 1.2 Auth guards on admin endpoints | 1 day | Prevents unauthorized admin access |
| P0 | 1.3 Token revocation | 2 days | Prevents session hijacking |
| P0 | 1.5 Database SSL | 0.5 days | Encrypts data in transit |
| P1 | 1.4 PII encryption at rest | 3 days | Compliance requirement |
| P1 | 2.1 API key timing attack fix | 1 day | Prevents key enumeration |
| P1 | 2.2-2.5 CORS/Helmet/CSRF/Rate limiting | 2 days | Standard web security |
| P1 | 3.1 Remove hardcoded tenant ID | 0.5 days | Fixes admin auth bypass |
| P2 | 3.2-3.3 Cleanup hardcoded values | 1 day | Code hygiene |
| P2 | 4.1-4.2 Dashboard completion | 3 days | Feature completeness |
| P2 | 4.3 Provider retry/circuit breaker | 2 days | Production resilience |
| P2 | 4.4 API key permissions | 1 day | Authorization enforcement |
| P3 | 5.1-5.2 Test coverage | 5-10 days | Quality assurance |
| P3 | 6.1-6.5 Production infra | 5 days | Operations readiness |

**Estimated total: ~25-35 dev days for full production readiness**

---

## Verification
After each phase:
1. Run full E2E test suite
2. Security scan: audit npm dependencies, check for exposed secrets
3. Manual QA: test all 3 decision outcomes (approve/deny/review) via browser
4. Verify tenant isolation: create 2 test tenants, confirm data separation
