# Salis Verification Platform - Technical Blueprint

## Executive Summary

This document outlines the complete technical architecture and implementation plan for the **Salis Verification Platform** — an enterprise-grade identity verification and fraud prevention orchestration system. The platform enables financial institutions to:

1. **Orchestrate multiple verification providers** through a unified interface
2. **Bring their own API keys (BYOK)** for providers they already have contracts with
3. **Design custom verification workflows** using a no-code visual builder
4. **Configure decision rules** for automated approve/deny/review logic
5. **Manage cases** requiring manual review with full audit trails

### Key Differentiators from Competitors

| Feature | Grid (Competitor) | Salis (Our Platform) |
|---------|------------------|----------------------|
| Pre-integrated providers | ✓ | ✓ |
| BYOK (Bring Your Own Keys) | ✗ | ✓ |
| Customer-owned provider configs | ✗ | ✓ |
| Hybrid model (our providers + theirs) | ✗ | ✓ |
| White-label capability | Limited | Full |

---

## Part 1: Architecture Foundation

### 1.1 High-Level System Architecture

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              PRESENTATION LAYER                                  │
├─────────────────────────────────────────────────────────────────────────────────┤
│  ┌──────────────────────┐  ┌──────────────────────┐  ┌──────────────────────┐   │
│  │   Admin Dashboard    │  │  Customer Dashboard  │  │    Public API        │   │
│  │   (Salis Internal)   │  │  (Tenants)          │  │    (REST/GraphQL)    │   │
│  └──────────────────────┘  └──────────────────────┘  └──────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              API GATEWAY LAYER                                   │
├─────────────────────────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐     │
│  │ Rate Limiter │  │ Auth/AuthZ   │  │ Request      │  │ Tenant Context   │     │
│  │              │  │ (JWT/OAuth)  │  │ Validator    │  │ Resolver         │     │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────────┘     │
└─────────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              SERVICE LAYER                                       │
├─────────────────────────────────────────────────────────────────────────────────┤
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐  ┌──────────────┐   │
│  │ Workflow       │  │ Decision       │  │ Provider       │  │ Case         │   │
│  │ Service        │  │ Engine         │  │ Gateway        │  │ Management   │   │
│  └────────────────┘  └────────────────┘  └────────────────┘  └──────────────┘   │
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐  ┌──────────────┐   │
│  │ Identity       │  │ Tenant         │  │ Vault          │  │ Audit        │   │
│  │ Service        │  │ Service        │  │ Service        │  │ Service      │   │
│  └────────────────┘  └────────────────┘  └────────────────┘  └──────────────┘   │
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐  ┌──────────────┐   │
│  │ Notification   │  │ Analytics      │  │ User           │  │ Webhook      │   │
│  │ Service        │  │ Service        │  │ Service        │  │ Service      │   │
│  └────────────────┘  └────────────────┘  └────────────────┘  └──────────────┘   │
└─────────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              DATA LAYER                                          │
├─────────────────────────────────────────────────────────────────────────────────┤
│  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐               │
│  │ PostgreSQL       │  │ Redis            │  │ HashiCorp Vault  │               │
│  │ (Primary DB)     │  │ (Cache/Queue)    │  │ (Secrets)        │               │
│  └──────────────────┘  └──────────────────┘  └──────────────────┘               │
│  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐               │
│  │ Elasticsearch    │  │ S3/Minio         │  │ ClickHouse       │               │
│  │ (Search/Logs)    │  │ (Documents)      │  │ (Analytics)      │               │
│  └──────────────────┘  └──────────────────┘  └──────────────────┘               │
└─────────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                         EXTERNAL PROVIDER LAYER                                  │
├─────────────────────────────────────────────────────────────────────────────────┤
│  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐    │
│  │  Equifax   │ │ Experian   │ │ TransUnion │ │   Veriff   │ │   OFAC     │    │
│  └────────────┘ └────────────┘ └────────────┘ └────────────┘ └────────────┘    │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐    │
│  │ Fingerprint│ │MoneyThumb  │ │Resistant AI│ │  Custom    │ │  ...more   │    │
│  └────────────┘ └────────────┘ └────────────┘ └────────────┘ └────────────┘    │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### 1.2 Technology Stack

| Layer | Technology | Justification |
|-------|------------|---------------|
| **Frontend** | Next.js 14+ (App Router) | SSR, RSC, excellent DX, TypeScript native |
| **UI Components** | shadcn/ui + Tailwind | Accessible, customizable, consistent |
| **State Management** | Zustand + TanStack Query | Lightweight, powerful data fetching |
| **Workflow Editor** | React Flow | Mature, customizable node-based editor |
| **Backend Framework** | Node.js + NestJS | Enterprise patterns, DI, modularity |
| **API Layer** | REST + GraphQL (optional) | REST for simplicity, GraphQL for complex queries |
| **Primary Database** | PostgreSQL 16+ | ACID, JSON support, Row-Level Security |
| **Cache/Queue** | Redis 7+ | Sessions, caching, pub/sub, queues |
| **Search** | Elasticsearch 8 | Full-text search, audit log analysis |
| **Secret Management** | HashiCorp Vault | Industry standard for secrets |
| **Object Storage** | S3 / MinIO | Documents, PII files |
| **Analytics DB** | ClickHouse | High-performance analytics |
| **Message Queue** | BullMQ (Redis-based) | Reliable job processing |
| **Container Runtime** | Docker + Kubernetes | Scalable, portable |
| **Infrastructure** | Terraform | IaC for reproducibility |

### 1.3 Multi-Tenancy Architecture

We implement **hybrid multi-tenancy** with strict data isolation:

```
┌─────────────────────────────────────────────────────────────────┐
│                    MULTI-TENANCY MODEL                          │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  Database Level: Single Database, Schema-per-Tenant             │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │                    PostgreSQL                            │   │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐   │   │
│  │  │ public   │ │ tenant_a │ │ tenant_b │ │ tenant_c │   │   │
│  │  │ (shared) │ │ (schema) │ │ (schema) │ │ (schema) │   │   │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘   │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                 │
│  Application Level: Tenant Context Injection                    │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │  Every request → Resolve Tenant → Set search_path       │   │
│  │  Every query → Automatic tenant_id filtering (RLS)      │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                 │
│  Secret Level: Per-Tenant Vault Paths                          │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │  /secrets/tenants/{tenant_id}/providers/{provider_id}   │   │
│  │  Completely isolated encryption keys per tenant         │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

**Why Schema-per-Tenant?**
- Logical isolation without database overhead
- Easy tenant-specific backups and migrations
- PostgreSQL Row-Level Security (RLS) as second layer
- Shared infrastructure cost efficiency

---

## Part 2: Security & Compliance Framework

### 2.1 Security Architecture

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                         SECURITY ARCHITECTURE                                    │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │                        PERIMETER SECURITY                               │   │
│  │  • WAF (AWS WAF / Cloudflare)                                          │   │
│  │  • DDoS Protection                                                      │   │
│  │  • TLS 1.3 termination                                                 │   │
│  │  • IP allowlisting (optional, per-tenant)                              │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                    │                                           │
│                                    ▼                                           │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │                     APPLICATION SECURITY                                │   │
│  │  • JWT + Refresh Token authentication                                  │   │
│  │  • OAuth 2.0 / OIDC for SSO                                           │   │
│  │  • RBAC + ABAC authorization                                          │   │
│  │  • Request signing (HMAC) for webhooks                                │   │
│  │  • API key rotation                                                    │   │
│  │  • Rate limiting (per-tenant, per-endpoint)                           │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                    │                                           │
│                                    ▼                                           │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │                        DATA SECURITY                                    │   │
│  │  • Encryption at rest (AES-256)                                        │   │
│  │  • Encryption in transit (TLS 1.3)                                     │   │
│  │  • Field-level encryption for PII                                      │   │
│  │  • Tenant-specific encryption keys (envelope encryption)               │   │
│  │  • Database-level RLS (Row-Level Security)                            │   │
│  │  • Automatic PII masking in logs                                       │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                    │                                           │
│                                    ▼                                           │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │                      SECRET MANAGEMENT                                  │   │
│  │  • HashiCorp Vault for all secrets                                     │   │
│  │  • Dynamic database credentials                                        │   │
│  │  • Automatic rotation                                                  │   │
│  │  • Audit logging of all secret access                                  │   │
│  │  • Zero plaintext secrets in code/config                               │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### 2.2 BYOK (Bring Your Own Keys) Security Model

This is the critical differentiator. Tenant API keys must be:
1. **Encrypted at rest** with tenant-specific keys
2. **Never logged** in plaintext
3. **Never accessible** to other tenants or Salis employees without explicit permission
4. **Auditable** for all access attempts

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                          BYOK KEY FLOW                                          │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│   Customer Dashboard                                                            │
│   ┌───────────────────────────────┐                                            │
│   │  "Add Equifax API Key"        │                                            │
│   │  [api_key: ********]          │                                            │
│   │  [api_secret: ********]       │                                            │
│   │  [Submit]                     │                                            │
│   └───────────────────────────────┘                                            │
│                │                                                                │
│                ▼                                                                │
│   ┌───────────────────────────────┐                                            │
│   │  Vault Service                │                                            │
│   │  ┌───────────────────────────┐│                                            │
│   │  │ 1. Get Tenant's KEK       ││  KEK = Key Encryption Key                  │
│   │  │    (Master Key)           ││  Unique per tenant, stored in Vault        │
│   │  │                           ││                                            │
│   │  │ 2. Generate DEK           ││  DEK = Data Encryption Key                 │
│   │  │    (Per-secret key)       ││  Random per secret                         │
│   │  │                           ││                                            │
│   │  │ 3. Encrypt API key with   ││                                            │
│   │  │    DEK (AES-256-GCM)      ││                                            │
│   │  │                           ││                                            │
│   │  │ 4. Encrypt DEK with KEK   ││  Envelope encryption                       │
│   │  │                           ││                                            │
│   │  │ 5. Store encrypted blob   ││                                            │
│   │  └───────────────────────────┘│                                            │
│   └───────────────────────────────┘                                            │
│                │                                                                │
│                ▼                                                                │
│   ┌───────────────────────────────────────────────────────────────────────┐    │
│   │  Vault Storage                                                        │    │
│   │  Path: /secrets/data/tenants/{tenant_id}/providers/{provider_id}     │    │
│   │  ┌─────────────────────────────────────────────────────────────────┐ │    │
│   │  │ {                                                               │ │    │
│   │  │   "encrypted_credentials": "base64...",                        │ │    │
│   │  │   "encrypted_dek": "base64...",                                │ │    │
│   │  │   "algorithm": "AES-256-GCM",                                  │ │    │
│   │  │   "key_version": 1,                                            │ │    │
│   │  │   "created_at": "2024-01-15T...",                              │ │    │
│   │  │   "created_by": "user_123",                                    │ │    │
│   │  │   "last_rotated": null                                         │ │    │
│   │  │ }                                                               │ │    │
│   │  └─────────────────────────────────────────────────────────────────┘ │    │
│   └───────────────────────────────────────────────────────────────────────┘    │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### 2.3 Access Control Matrix

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                         ROLE-BASED ACCESS CONTROL                               │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│  SALIS ADMIN ROLES (Internal)                                                   │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │ Role              │ Permissions                                        │   │
│  ├───────────────────┼────────────────────────────────────────────────────┤   │
│  │ super_admin       │ Everything (break-glass only)                      │   │
│  │ platform_admin    │ Manage tenants, view aggregated metrics           │   │
│  │ support_engineer  │ View tenant configs (not secrets), assist debug    │   │
│  │ billing_admin     │ Manage subscriptions, view usage                   │   │
│  │ security_auditor  │ Read-only access to audit logs                     │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
│  TENANT ROLES (Per Customer)                                                    │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │ Role              │ Permissions                                        │   │
│  ├───────────────────┼────────────────────────────────────────────────────┤   │
│  │ tenant_owner      │ Full access to tenant resources                    │   │
│  │ tenant_admin      │ Manage users, workflows, settings                  │   │
│  │ compliance_officer│ Manage cases, view all verifications              │   │
│  │ operations_user   │ Run verifications, manage assigned cases          │   │
│  │ developer         │ API access, sandbox, webhook config               │   │
│  │ viewer            │ Read-only dashboard access                         │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
│  KEY PRINCIPLE: Salis admins CANNOT access tenant API keys by default.         │
│  Break-glass access requires: dual approval + audit log + time-limited token   │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### 2.4 Compliance Requirements

| Standard | Requirements | Implementation |
|----------|--------------|----------------|
| **SOC 2 Type II** | Security, Availability, Processing Integrity | Audit logs, access controls, encryption |
| **ISO 27001** | Information security management | Documented policies, risk assessments |
| **GDPR** | Data protection, right to erasure | PII tracking, data retention policies |
| **PCI DSS** | Payment card data security | Tokenization, no card storage |
| **CCPA** | California consumer privacy | Consent management, data export |

---

## Part 3: Database Architecture

### 3.1 Schema Design

We use a **schema-per-tenant** model with a shared `public` schema for platform-level data.

```sql
-- ============================================================================
-- PUBLIC SCHEMA (Shared Platform Data)
-- ============================================================================

-- Core tenant registry (Salis admin managed)
CREATE TABLE public.tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(63) UNIQUE NOT NULL,  -- Used in URLs: app.salis.io/{slug}
    name VARCHAR(255) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active',  -- active, suspended, trial, churned
    plan VARCHAR(50) NOT NULL DEFAULT 'starter',   -- starter, professional, enterprise
    settings JSONB NOT NULL DEFAULT '{}',
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

-- Platform-level provider catalog (what providers we support)
CREATE TABLE public.provider_catalog (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) UNIQUE NOT NULL,  -- equifax, experian, veriff, etc.
    name VARCHAR(100) NOT NULL,
    category VARCHAR(50) NOT NULL,     -- credit_bureau, identity, document, aml, etc.
    description TEXT,
    logo_url VARCHAR(500),
    documentation_url VARCHAR(500),
    is_active BOOLEAN NOT NULL DEFAULT true,
    requires_credentials BOOLEAN NOT NULL DEFAULT true,
    supported_operations JSONB NOT NULL DEFAULT '[]',  -- ['kyc', 'credit_check', 'aml']
    credential_schema JSONB NOT NULL,  -- JSON Schema for required credentials
    default_config JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Salis internal users (platform admins)
CREATE TABLE public.admin_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL,
    mfa_secret VARCHAR(255),
    mfa_enabled BOOLEAN NOT NULL DEFAULT false,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

-- ============================================================================
-- TENANT SCHEMA TEMPLATE (Created per tenant)
-- ============================================================================

-- This template is executed when a new tenant is created
-- Schema name: tenant_{tenant_id} (e.g., tenant_abc123)

-- Users within the tenant
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255),
    name VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL,
    avatar_url VARCHAR(500),
    phone VARCHAR(50),
    mfa_enabled BOOLEAN NOT NULL DEFAULT false,
    mfa_secret VARCHAR(255),
    email_verified BOOLEAN NOT NULL DEFAULT false,
    last_login_at TIMESTAMPTZ,
    settings JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,
    UNIQUE(email)
);

-- API keys for programmatic access
CREATE TABLE api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    key_hash VARCHAR(255) NOT NULL,  -- SHA-256 hash of the key
    key_prefix VARCHAR(10) NOT NULL, -- First 8 chars for identification
    environment VARCHAR(20) NOT NULL DEFAULT 'sandbox', -- sandbox, production
    permissions JSONB NOT NULL DEFAULT '[]',
    rate_limit INTEGER DEFAULT 1000,  -- requests per minute
    last_used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ
);

-- Provider configurations (links to their API keys in Vault)
CREATE TABLE provider_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_code VARCHAR(50) NOT NULL,  -- References public.provider_catalog.code
    name VARCHAR(100) NOT NULL,          -- Display name: "Equifax Production"
    environment VARCHAR(20) NOT NULL,    -- sandbox, production
    is_byok BOOLEAN NOT NULL DEFAULT false,  -- Bring Your Own Keys?
    vault_path VARCHAR(500),             -- Path in Vault for credentials
    config JSONB NOT NULL DEFAULT '{}',  -- Provider-specific config (non-secret)
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    last_health_check TIMESTAMPTZ,
    health_status VARCHAR(20),
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Workflow definitions
CREATE TABLE workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    status VARCHAR(20) NOT NULL DEFAULT 'draft', -- draft, active, archived
    is_template BOOLEAN NOT NULL DEFAULT false,
    trigger_type VARCHAR(50) NOT NULL,  -- api, webhook, scheduled
    definition JSONB NOT NULL,           -- Visual workflow definition
    compiled_definition JSONB,           -- Optimized for execution
    settings JSONB NOT NULL DEFAULT '{}',
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ
);

-- Workflow versions (for history/rollback)
CREATE TABLE workflow_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id),
    version INTEGER NOT NULL,
    definition JSONB NOT NULL,
    compiled_definition JSONB,
    change_summary TEXT,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(workflow_id, version)
);

-- Decision rules for automated decisioning
CREATE TABLE decision_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    rule_set JSONB NOT NULL,  -- Array of conditions and actions
    priority INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    applies_to JSONB NOT NULL DEFAULT '[]',  -- workflow IDs or 'all'
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Verification requests (main transaction table)
CREATE TABLE verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_id VARCHAR(100),  -- Customer's reference ID
    workflow_id UUID REFERENCES workflows(id),
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    -- pending, in_progress, completed, failed, cancelled, review_required
    
    -- Subject information (encrypted PII)
    subject_type VARCHAR(20) NOT NULL, -- individual, business
    subject_data_encrypted BYTEA NOT NULL,  -- Encrypted JSON
    subject_data_hash VARCHAR(64) NOT NULL, -- For deduplication
    
    -- Results
    final_decision VARCHAR(30),  -- approved, denied, review, manual
    decision_reasons JSONB NOT NULL DEFAULT '[]',
    risk_score DECIMAL(5,2),
    risk_signals JSONB NOT NULL DEFAULT '[]',
    
    -- Metadata
    source VARCHAR(50),  -- api, dashboard, webhook
    ip_address INET,
    user_agent TEXT,
    metadata JSONB NOT NULL DEFAULT '{}',
    
    -- Timing
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    
    -- Indexes for common queries
    CONSTRAINT idx_verifications_external_id UNIQUE(external_id)
);

-- Individual check executions within a verification
CREATE TABLE verification_checks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    verification_id UUID NOT NULL REFERENCES verifications(id),
    provider_config_id UUID NOT NULL REFERENCES provider_configs(id),
    check_type VARCHAR(50) NOT NULL,  -- kyc, credit, aml, document, etc.
    
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    -- pending, in_progress, completed, failed, skipped
    
    -- Request/Response (encrypted)
    request_data_encrypted BYTEA,
    response_data_encrypted BYTEA,
    
    -- Normalized results
    result_status VARCHAR(30),  -- pass, fail, review, error
    result_code VARCHAR(50),
    result_message TEXT,
    result_data JSONB NOT NULL DEFAULT '{}',  -- Normalized, non-PII data
    
    -- Performance
    latency_ms INTEGER,
    retry_count INTEGER NOT NULL DEFAULT 0,
    
    -- Timing
    queued_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Cases for manual review
CREATE TABLE cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_number VARCHAR(20) UNIQUE NOT NULL,  -- Human-readable: CASE-2024-00001
    verification_id UUID REFERENCES verifications(id),
    
    status VARCHAR(30) NOT NULL DEFAULT 'open',
    -- open, in_progress, pending_info, resolved, escalated
    
    priority VARCHAR(20) NOT NULL DEFAULT 'normal',  -- low, normal, high, critical
    category VARCHAR(50),
    
    assigned_to UUID REFERENCES users(id),
    assigned_at TIMESTAMPTZ,
    
    resolution VARCHAR(50),  -- approved, denied, escalated
    resolution_notes TEXT,
    resolved_by UUID REFERENCES users(id),
    resolved_at TIMESTAMPTZ,
    
    due_at TIMESTAMPTZ,
    sla_breached BOOLEAN NOT NULL DEFAULT false,
    
    tags VARCHAR(50)[] DEFAULT '{}',
    metadata JSONB NOT NULL DEFAULT '{}',
    
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Case comments/notes
CREATE TABLE case_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES cases(id),
    user_id UUID REFERENCES users(id),
    content TEXT NOT NULL,
    is_internal BOOLEAN NOT NULL DEFAULT true,  -- Internal vs customer-visible
    attachments JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Comprehensive audit log
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type VARCHAR(100) NOT NULL,
    event_category VARCHAR(50) NOT NULL,
    actor_type VARCHAR(20) NOT NULL,  -- user, api_key, system, admin
    actor_id UUID,
    actor_email VARCHAR(255),
    resource_type VARCHAR(50),
    resource_id UUID,
    action VARCHAR(50) NOT NULL,
    changes JSONB,  -- Before/after for updates
    metadata JSONB NOT NULL DEFAULT '{}',
    ip_address INET,
    user_agent TEXT,
    request_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Webhooks configuration
CREATE TABLE webhooks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    url VARCHAR(500) NOT NULL,
    secret VARCHAR(255) NOT NULL,  -- For HMAC signing
    events VARCHAR(100)[] NOT NULL,  -- ['verification.completed', 'case.created']
    is_active BOOLEAN NOT NULL DEFAULT true,
    headers JSONB NOT NULL DEFAULT '{}',
    retry_config JSONB NOT NULL DEFAULT '{"max_retries": 3, "backoff": "exponential"}',
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Webhook delivery logs
CREATE TABLE webhook_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    webhook_id UUID NOT NULL REFERENCES webhooks(id),
    event_type VARCHAR(100) NOT NULL,
    payload JSONB NOT NULL,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_attempt_at TIMESTAMPTZ,
    last_response_code INTEGER,
    last_response_body TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',  -- pending, delivered, failed
    next_retry_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create indexes
CREATE INDEX idx_verifications_status ON verifications(status);
CREATE INDEX idx_verifications_created_at ON verifications(created_at DESC);
CREATE INDEX idx_verifications_subject_hash ON verifications(subject_data_hash);
CREATE INDEX idx_verification_checks_verification_id ON verification_checks(verification_id);
CREATE INDEX idx_cases_status ON cases(status);
CREATE INDEX idx_cases_assigned_to ON cases(assigned_to);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_logs_resource ON audit_logs(resource_type, resource_id);
```

### 3.2 Data Encryption Strategy

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                      FIELD-LEVEL ENCRYPTION                                     │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│  PII Fields (Always Encrypted):                                                 │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │  • subject_data (SSN, DOB, full name, address)                         │   │
│  │  • request_data (API request with PII)                                 │   │
│  │  • response_data (API response with PII)                               │   │
│  │  • Provider API credentials (separate Vault path)                      │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
│  Encryption Method:                                                             │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │  Algorithm: AES-256-GCM (authenticated encryption)                     │   │
│  │  Key Management: Envelope encryption with Vault                        │   │
│  │  Key Rotation: Automatic, configurable per tenant                      │   │
│  │                                                                        │   │
│  │  Flow:                                                                 │   │
│  │  1. Get tenant's current Data Encryption Key (DEK) from Vault         │   │
│  │  2. Encrypt field value with DEK                                       │   │
│  │  3. Prepend key version to ciphertext                                  │   │
│  │  4. Store in database as BYTEA                                         │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
│  Searchable Encrypted Fields:                                                   │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │  For fields that need to be searchable (e.g., SSN lookup):            │   │
│  │  • Store SHA-256 hash alongside encrypted value                        │   │
│  │  • Use blind index with tenant-specific HMAC key                      │   │
│  │  • Never log or expose the hash                                        │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

---

## Part 4: Core Services Architecture

### 4.1 Service Overview

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                         MICROSERVICES ARCHITECTURE                              │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │                         API GATEWAY                                     │   │
│  │  • Request routing                                                      │   │
│  │  • Authentication (JWT validation)                                      │   │
│  │  • Rate limiting                                                        │   │
│  │  • Request/Response logging                                            │   │
│  │  • Tenant context injection                                            │   │
│  │  Port: 3000                                                            │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                         │                                       │
│         ┌───────────────────────────────┼───────────────────────────────┐       │
│         ▼                               ▼                               ▼       │
│  ┌──────────────┐               ┌──────────────┐               ┌──────────────┐ │
│  │ Identity     │               │ Workflow     │               │ Provider     │ │
│  │ Service      │               │ Service      │               │ Gateway      │ │
│  │              │               │              │               │              │ │
│  │ • User CRUD  │               │ • Workflow   │               │ • Adapter    │ │
│  │ • Auth       │               │   CRUD       │               │   pattern    │ │
│  │ • Sessions   │               │ • Versioning │               │ • Credential │ │
│  │ • API Keys   │               │ • Validation │               │   retrieval  │ │
│  │              │               │              │               │ • Response   │ │
│  │ Port: 3001   │               │ Port: 3002   │               │   normalize  │ │
│  └──────────────┘               └──────────────┘               └──────────────┘ │
│         │                               │                               │       │
│         │                               ▼                               │       │
│         │                       ┌──────────────┐                        │       │
│         │                       │ Orchestrator │◄───────────────────────┘       │
│         │                       │ Engine       │                                │
│         │                       │              │                                │
│         │                       │ • Execution  │                                │
│         │                       │ • State mgmt │                                │
│         │                       │ • Retries    │                                │
│         │                       │ • Parallel   │                                │
│         │                       │   execution  │                                │
│         │                       │              │                                │
│         │                       │ Port: 3003   │                                │
│         │                       └──────────────┘                                │
│         │                               │                                       │
│         │                               ▼                                       │
│         │                       ┌──────────────┐                                │
│         │                       │ Decision     │                                │
│         │                       │ Engine       │                                │
│         │                       │              │                                │
│         │                       │ • Rule eval  │                                │
│         │                       │ • Risk score │                                │
│         │                       │ • Actions    │                                │
│         │                       │              │                                │
│         │                       │ Port: 3004   │                                │
│         │                       └──────────────┘                                │
│         │                               │                                       │
│         ▼                               ▼                                       │
│  ┌──────────────┐               ┌──────────────┐               ┌──────────────┐ │
│  │ Case         │               │ Audit        │               │ Webhook      │ │
│  │ Management   │               │ Service      │               │ Service      │ │
│  │              │               │              │               │              │ │
│  │ • Cases CRUD │               │ • Log ingest │               │ • Delivery   │ │
│  │ • Assignment │               │ • Search     │               │ • Retry      │ │
│  │ • SLA track  │               │ • Retention  │               │ • Signing    │ │
│  │              │               │              │               │              │ │
│  │ Port: 3005   │               │ Port: 3006   │               │ Port: 3007   │ │
│  └──────────────┘               └──────────────┘               └──────────────┘ │
│                                                                                 │
│  ┌──────────────┐               ┌──────────────┐               ┌──────────────┐ │
│  │ Vault        │               │ Tenant       │               │ Analytics    │ │
│  │ Service      │               │ Service      │               │ Service      │ │
│  │              │               │              │               │              │ │
│  │ • Secret     │               │ • Tenant     │               │ • Metrics    │ │
│  │   encrypt    │               │   CRUD       │               │ • Reports    │ │
│  │ • Secret     │               │ • Schema     │               │ • Dashboards │ │
│  │   decrypt    │               │   provision  │               │              │ │
│  │ • Rotation   │               │ • Settings   │               │              │ │
│  │              │               │              │               │              │ │
│  │ Port: 3008   │               │ Port: 3009   │               │ Port: 3010   │ │
│  └──────────────┘               └──────────────┘               └──────────────┘ │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### 4.2 Orchestrator Engine Detail

The Orchestrator is the heart of the platform. It executes verification workflows.

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                         ORCHESTRATOR ENGINE                                     │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│  Workflow Execution Flow:                                                       │
│                                                                                 │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐    ┌─────────────┐      │
│  │   START     │───▶│   Parse     │───▶│   Create    │───▶│  Execute    │      │
│  │  Request    │    │  Workflow   │    │  Context    │    │   Steps     │      │
│  └─────────────┘    └─────────────┘    └─────────────┘    └──────┬──────┘      │
│                                                                   │             │
│                    ┌─────────────────────────────────────────────┘             │
│                    ▼                                                            │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │                       STEP EXECUTOR                                     │   │
│  │                                                                         │   │
│  │   ┌─────────────┐   ┌─────────────┐   ┌─────────────┐                  │   │
│  │   │  Provider   │   │  Condition  │   │  Decision   │                  │   │
│  │   │   Check     │   │   Gate      │   │   Node      │                  │   │
│  │   └─────────────┘   └─────────────┘   └─────────────┘                  │   │
│  │          │                 │                 │                          │   │
│  │          ▼                 ▼                 ▼                          │   │
│  │   ┌─────────────┐   ┌─────────────┐   ┌─────────────┐                  │   │
│  │   │  Parallel   │   │   Delay     │   │   Webhook   │                  │   │
│  │   │  Executor   │   │   Node      │   │   Trigger   │                  │   │
│  │   └─────────────┘   └─────────────┘   └─────────────┘                  │   │
│  │                                                                         │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                    │                                                            │
│                    ▼                                                            │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │                    STATE MANAGEMENT                                     │   │
│  │                                                                         │   │
│  │   Execution State stored in Redis:                                      │   │
│  │   {                                                                     │   │
│  │     "execution_id": "exec_123",                                        │   │
│  │     "verification_id": "ver_456",                                      │   │
│  │     "current_step": "equifax_credit_check",                            │   │
│  │     "status": "running",                                               │   │
│  │     "context": {                                                       │   │
│  │       "subject": { ... },  // Encrypted reference                      │   │
│  │       "results": {                                                     │   │
│  │         "step_1": { "status": "completed", "result": {...} },         │   │
│  │         "step_2": { "status": "running" }                             │   │
│  │       }                                                                │   │
│  │     },                                                                 │   │
│  │     "started_at": "2024-01-15T10:00:00Z"                              │   │
│  │   }                                                                     │   │
│  │                                                                         │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                    │                                                            │
│                    ▼                                                            │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐                         │
│  │  Complete   │───▶│  Decision   │───▶│   Output    │                         │
│  │  Workflow   │    │   Engine    │    │   Result    │                         │
│  └─────────────┘    └─────────────┘    └─────────────┘                         │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

**Workflow Definition Schema:**

```typescript
interface WorkflowDefinition {
  id: string;
  name: string;
  version: number;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  settings: {
    timeout_seconds: number;
    retry_policy: RetryPolicy;
    parallel_execution: boolean;
  };
}

interface WorkflowNode {
  id: string;
  type: 'start' | 'end' | 'provider_check' | 'condition' | 'decision' | 'parallel' | 'delay' | 'webhook';
  position: { x: number; y: number };  // For visual editor
  data: ProviderCheckData | ConditionData | DecisionData | ParallelData | DelayData;
}

interface ProviderCheckData {
  provider_config_id: string;
  check_type: string;
  input_mapping: Record<string, string>;  // Maps workflow context to provider input
  output_mapping: Record<string, string>; // Maps provider output to workflow context
  timeout_seconds?: number;
  retry_policy?: RetryPolicy;
}

interface ConditionData {
  conditions: Array<{
    field: string;        // JSONPath to value in context
    operator: 'eq' | 'ne' | 'gt' | 'lt' | 'gte' | 'lte' | 'contains' | 'regex';
    value: any;
    next_node: string;    // Node ID to go to if true
  }>;
  default_node: string;   // Node ID if no conditions match
}

interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  condition?: string;     // Optional condition label
}
```

### 4.3 Decision Engine Detail

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                          DECISION ENGINE                                        │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│  Input: Verification results from all checks                                    │
│  Output: Final decision + reasoning                                             │
│                                                                                 │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │                      RULE EVALUATION FLOW                               │   │
│  │                                                                         │   │
│  │   1. Collect all check results                                         │   │
│  │   2. Normalize to standard schema                                      │   │
│  │   3. Calculate risk score                                              │   │
│  │   4. Evaluate rules (priority order)                                   │   │
│  │   5. Execute first matching rule's action                              │   │
│  │   6. Log decision trail                                                │   │
│  │                                                                         │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
│  Rule Definition Schema:                                                        │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │  {                                                                      │   │
│  │    "id": "rule_001",                                                   │   │
│  │    "name": "High Risk Auto-Deny",                                      │   │
│  │    "priority": 100,  // Higher = evaluated first                       │   │
│  │    "conditions": {                                                     │   │
│  │      "operator": "AND",                                                │   │
│  │      "rules": [                                                        │   │
│  │        {                                                               │   │
│  │          "field": "checks.aml.result.watchlist_match",                │   │
│  │          "operator": "equals",                                         │   │
│  │          "value": true                                                 │   │
│  │        },                                                              │   │
│  │        {                                                               │   │
│  │          "field": "checks.aml.result.match_score",                    │   │
│  │          "operator": "greater_than",                                   │   │
│  │          "value": 0.9                                                  │   │
│  │        }                                                               │   │
│  │      ]                                                                 │   │
│  │    },                                                                  │   │
│  │    "action": {                                                         │   │
│  │      "decision": "deny",                                               │   │
│  │      "reason": "High-confidence watchlist match",                      │   │
│  │      "create_case": true,                                              │   │
│  │      "case_priority": "critical",                                      │   │
│  │      "notify": ["compliance@customer.com"]                             │   │
│  │    }                                                                   │   │
│  │  }                                                                      │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
│  Risk Score Calculation:                                                        │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │                                                                         │   │
│  │   Risk Score = Σ (signal_weight × signal_value) / max_score × 100     │   │
│  │                                                                         │   │
│  │   Signal Weights (configurable per tenant):                            │   │
│  │   • AML watchlist match:      +50                                      │   │
│  │   • Identity mismatch:        +30                                      │   │
│  │   • Device anomaly:           +20                                      │   │
│  │   • Document fraud detected:  +40                                      │   │
│  │   • Synthetic ID indicators:  +35                                      │   │
│  │   • High-risk geography:      +15                                      │   │
│  │   • Velocity anomaly:         +25                                      │   │
│  │                                                                         │   │
│  │   Thresholds:                                                          │   │
│  │   • 0-30:   Low risk → Auto-approve                                   │   │
│  │   • 31-60:  Medium risk → Additional checks                           │   │
│  │   • 61-80:  High risk → Manual review                                 │   │
│  │   • 81-100: Critical → Auto-deny + escalate                           │   │
│  │                                                                         │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### 4.4 Provider Gateway & Adapter Pattern

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                         PROVIDER GATEWAY                                        │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │                      ADAPTER ARCHITECTURE                               │   │
│  │                                                                         │   │
│  │                         ┌──────────────────┐                           │   │
│  │                         │ Provider Gateway │                           │   │
│  │                         │   Controller     │                           │   │
│  │                         └────────┬─────────┘                           │   │
│  │                                  │                                      │   │
│  │                    ┌─────────────┼─────────────┐                       │   │
│  │                    ▼             ▼             ▼                       │   │
│  │            ┌───────────┐ ┌───────────┐ ┌───────────┐                  │   │
│  │            │  Adapter  │ │  Adapter  │ │  Adapter  │                  │   │
│  │            │  Factory  │ │  Registry │ │  Manager  │                  │   │
│  │            └─────┬─────┘ └───────────┘ └───────────┘                  │   │
│  │                  │                                                      │   │
│  │     ┌────────────┼────────────┬────────────┬────────────┐             │   │
│  │     ▼            ▼            ▼            ▼            ▼             │   │
│  │ ┌────────┐ ┌────────┐  ┌────────┐  ┌────────┐  ┌────────────┐        │   │
│  │ │Equifax │ │Experian│  │TransUn │  │ Veriff │  │  Generic   │        │   │
│  │ │Adapter │ │Adapter │  │Adapter │  │Adapter │  │REST Adapter│        │   │
│  │ └────────┘ └────────┘  └────────┘  └────────┘  └────────────┘        │   │
│  │                                                                         │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
│  Adapter Interface:                                                             │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │  interface IProviderAdapter {                                           │   │
│  │    // Provider identification                                           │   │
│  │    readonly providerCode: string;                                       │   │
│  │    readonly supportedOperations: string[];                              │   │
│  │                                                                         │   │
│  │    // Credential management                                             │   │
│  │    validateCredentials(creds: ProviderCredentials): Promise<boolean>;  │   │
│  │    testConnection(creds: ProviderCredentials): Promise<HealthStatus>;  │   │
│  │                                                                         │   │
│  │    // Operations                                                        │   │
│  │    execute(                                                             │   │
│  │      operation: string,                                                 │   │
│  │      input: NormalizedInput,                                           │   │
│  │      credentials: ProviderCredentials,                                 │   │
│  │      config: ProviderConfig                                            │   │
│  │    ): Promise<NormalizedOutput>;                                       │   │
│  │                                                                         │   │
│  │    // Schema                                                            │   │
│  │    getInputSchema(operation: string): JSONSchema;                      │   │
│  │    getOutputSchema(operation: string): JSONSchema;                     │   │
│  │    getCredentialSchema(): JSONSchema;                                  │   │
│  │  }                                                                      │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
│  Credential Flow (BYOK):                                                        │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │                                                                         │   │
│  │   1. Orchestrator requests check execution                             │   │
│  │   2. Provider Gateway receives request                                 │   │
│  │   3. Lookup provider_config for tenant                                 │   │
│  │   4. If BYOK:                                                          │   │
│  │      a. Get encrypted credentials from Vault                          │   │
│  │      b. Decrypt with tenant's KEK                                     │   │
│  │   5. If not BYOK:                                                      │   │
│  │      a. Use Salis pooled credentials                                  │   │
│  │      b. Track usage for billing                                       │   │
│  │   6. Pass credentials to adapter                                       │   │
│  │   7. Execute API call                                                  │   │
│  │   8. Normalize response                                                │   │
│  │   9. Clear credentials from memory                                     │   │
│  │                                                                         │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

---

## Part 5: Frontend Architecture

### 5.1 Application Structure

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                      FRONTEND APPLICATION STRUCTURE                             │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│  apps/                                                                          │
│  ├── admin-dashboard/          # Salis internal admin                          │
│  │   ├── app/                                                                  │
│  │   │   ├── (auth)/           # Auth routes (login, mfa)                     │
│  │   │   ├── (dashboard)/      # Protected routes                             │
│  │   │   │   ├── tenants/      # Tenant management                            │
│  │   │   │   ├── providers/    # Provider catalog                             │
│  │   │   │   ├── analytics/    # Platform analytics                           │
│  │   │   │   ├── audit-logs/   # System audit logs                            │
│  │   │   │   └── settings/     # Platform settings                            │
│  │   │   └── api/              # API routes (BFF pattern)                     │
│  │   └── components/                                                           │
│  │                                                                              │
│  ├── customer-dashboard/       # Tenant customer dashboard                     │
│  │   ├── app/                                                                  │
│  │   │   ├── (auth)/                                                          │
│  │   │   ├── (dashboard)/                                                     │
│  │   │   │   ├── overview/     # Dashboard home                               │
│  │   │   │   ├── workflows/    # Workflow builder                             │
│  │   │   │   ├── verifications/# Verification history                         │
│  │   │   │   ├── cases/        # Case management                              │
│  │   │   │   ├── providers/    # Provider configuration (BYOK)                │
│  │   │   │   ├── rules/        # Decision rules                               │
│  │   │   │   ├── analytics/    # Tenant analytics                             │
│  │   │   │   ├── webhooks/     # Webhook configuration                        │
│  │   │   │   ├── api-keys/     # API key management                           │
│  │   │   │   ├── team/         # User management                              │
│  │   │   │   └── settings/     # Tenant settings                              │
│  │   │   └── api/                                                             │
│  │   └── components/                                                           │
│  │                                                                              │
│  packages/                                                                      │
│  ├── ui/                       # Shared UI components (shadcn-based)          │
│  ├── workflow-editor/          # React Flow workflow builder                  │
│  ├── rule-builder/             # Decision rule builder                        │
│  ├── api-client/               # Generated API client                         │
│  └── shared/                   # Shared utilities, types                      │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### 5.2 Key UI Components

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                         WORKFLOW BUILDER UI                                     │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │  ┌──────────┐                                                          │   │
│  │  │ Node     │  Node Types:                                             │   │
│  │  │ Palette  │  • Start (trigger)                                       │   │
│  │  │          │  • Provider Check                                        │   │
│  │  │ [Start]  │  • Condition (if/else)                                  │   │
│  │  │ [Check]  │  • Decision (approve/deny/review)                       │   │
│  │  │ [Cond.]  │  • Parallel (run multiple in parallel)                  │   │
│  │  │ [Decide] │  • Delay (wait)                                         │   │
│  │  │ [Para.]  │  • Webhook (call external)                              │   │
│  │  │ [Delay]  │  • End                                                  │   │
│  │  │ [Hook]   │                                                          │   │
│  │  │ [End]    │                                                          │   │
│  │  └──────────┘                                                          │   │
│  │                                                                         │   │
│  │  ┌─────────────────────────────────────────────────────────────┐       │   │
│  │  │                    CANVAS (React Flow)                      │       │   │
│  │  │                                                             │       │   │
│  │  │     ┌─────────┐                                            │       │   │
│  │  │     │  START  │                                            │       │   │
│  │  │     └────┬────┘                                            │       │   │
│  │  │          │                                                  │       │   │
│  │  │          ▼                                                  │       │   │
│  │  │     ┌─────────────┐     ┌─────────────┐                    │       │   │
│  │  │     │   Equifax   │────▶│   Veriff    │                    │       │   │
│  │  │     │ Credit Check│     │ ID Verify   │                    │       │   │
│  │  │     └─────────────┘     └──────┬──────┘                    │       │   │
│  │  │                                │                            │       │   │
│  │  │                                ▼                            │       │   │
│  │  │                        ┌───────────────┐                   │       │   │
│  │  │                        │  Condition:   │                   │       │   │
│  │  │                        │ Score > 700?  │                   │       │   │
│  │  │                        └───────┬───────┘                   │       │   │
│  │  │                       Yes │         │ No                   │       │   │
│  │  │                           ▼         ▼                      │       │   │
│  │  │                    ┌─────────┐ ┌─────────┐                 │       │   │
│  │  │                    │ APPROVE │ │  DENY   │                 │       │   │
│  │  │                    └─────────┘ └─────────┘                 │       │   │
│  │  │                                                             │       │   │
│  │  └─────────────────────────────────────────────────────────────┘       │   │
│  │                                                                         │   │
│  │  ┌───────────────────────────────────────────────────────────────────┐ │   │
│  │  │  Properties Panel (selected node)                                 │ │   │
│  │  │                                                                   │ │   │
│  │  │  Node: Equifax Credit Check                                      │ │   │
│  │  │  Provider: [Equifax - Production ▼]                              │ │   │
│  │  │  Check Type: [Consumer Credit Report ▼]                          │ │   │
│  │  │                                                                   │ │   │
│  │  │  Input Mapping:                                                   │ │   │
│  │  │  ├─ ssn: {{subject.ssn}}                                         │ │   │
│  │  │  ├─ firstName: {{subject.first_name}}                            │ │   │
│  │  │  └─ lastName: {{subject.last_name}}                              │ │   │
│  │  │                                                                   │ │   │
│  │  │  Output Mapping:                                                  │ │   │
│  │  │  └─ creditScore → results.credit_score                           │ │   │
│  │  │                                                                   │ │   │
│  │  │  [Test Node] [Delete]                                            │ │   │
│  │  └───────────────────────────────────────────────────────────────────┘ │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                      PROVIDER CONFIGURATION (BYOK)                              │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│  ┌─────────────────────────────────────────────────────────────────────────┐   │
│  │  Configure Provider: Equifax                                           │   │
│  │                                                                         │   │
│  │  ┌─────────────────────────────────────────────────────────────────┐   │   │
│  │  │  Configuration Type                                             │   │   │
│  │  │                                                                 │   │   │
│  │  │  ○ Use Salis Credentials (Pay per use)                         │   │   │
│  │  │    $0.50 per credit check, $0.30 per identity check            │   │   │
│  │  │                                                                 │   │   │
│  │  │  ● Bring Your Own Keys (BYOK)                                  │   │   │
│  │  │    Use your existing Equifax contract                          │   │   │
│  │  │                                                                 │   │   │
│  │  └─────────────────────────────────────────────────────────────────┘   │   │
│  │                                                                         │   │
│  │  ┌─────────────────────────────────────────────────────────────────┐   │   │
│  │  │  API Credentials                                                │   │   │
│  │  │                                                                 │   │   │
│  │  │  Environment: [Production ▼]                                   │   │   │
│  │  │                                                                 │   │   │
│  │  │  API Key:                                                       │   │   │
│  │  │  ┌─────────────────────────────────────────────────────────┐   │   │   │
│  │  │  │ ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●                       │   │   │   │
│  │  │  └─────────────────────────────────────────────────────────┘   │   │   │
│  │  │  [Show] [Copy]                                                 │   │   │
│  │  │                                                                 │   │   │
│  │  │  API Secret:                                                    │   │   │
│  │  │  ┌─────────────────────────────────────────────────────────┐   │   │   │
│  │  │  │ ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●           │   │   │   │
│  │  │  └─────────────────────────────────────────────────────────┘   │   │   │
│  │  │                                                                 │   │   │
│  │  │  Client ID:                                                    │   │   │
│  │  │  ┌─────────────────────────────────────────────────────────┐   │   │   │
│  │  │  │ EFX-CLIENT-123456789                                    │   │   │   │
│  │  │  └─────────────────────────────────────────────────────────┘   │   │   │
│  │  │                                                                 │   │   │
│  │  │  🔒 Your credentials are encrypted with AES-256 and stored    │   │   │
│  │  │     securely. Only you can access them.                        │   │   │
│  │  │                                                                 │   │   │
│  │  └─────────────────────────────────────────────────────────────────┘   │   │
│  │                                                                         │   │
│  │  [Test Connection]  [Save Configuration]                               │   │
│  │                                                                         │   │
│  │  Last tested: 2024-01-15 10:30:00 ✓ Connected                         │   │
│  │                                                                         │   │
│  └─────────────────────────────────────────────────────────────────────────┘   │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

---

## Part 6: Implementation Phases

### Phase 0: Project Setup & Infrastructure (2-3 weeks)

**Objective:** Establish the development foundation and infrastructure.

```
Week 1-2: Repository & DevOps Setup
├── Monorepo setup (Turborepo/Nx)
│   ├── apps/api-gateway
│   ├── apps/admin-dashboard
│   ├── apps/customer-dashboard
│   ├── services/identity-service
│   ├── services/workflow-service
│   ├── services/orchestrator-engine
│   ├── services/decision-engine
│   ├── services/provider-gateway
│   ├── services/vault-service
│   ├── services/case-service
│   ├── services/audit-service
│   ├── services/webhook-service
│   ├── services/tenant-service
│   ├── services/analytics-service
│   └── packages/*
├── Docker Compose for local development
├── CI/CD pipeline (GitHub Actions)
│   ├── Build & test on PR
│   ├── Security scanning (Snyk/Trivy)
│   ├── Deploy to staging on merge
│   └── Manual promote to production
├── Infrastructure as Code (Terraform)
│   ├── AWS/GCP base infrastructure
│   ├── Kubernetes cluster (EKS/GKE)
│   ├── Database instances (RDS/Cloud SQL)
│   ├── Redis cluster
│   ├── Elasticsearch cluster
│   ├── HashiCorp Vault setup
│   └── S3 buckets / Cloud Storage
└── Monitoring & Observability
    ├── Prometheus + Grafana
    ├── ELK Stack / Datadog
    └── PagerDuty integration

Week 3: Development Environment
├── Local development scripts
├── Database migrations framework (Prisma)
├── API documentation setup (OpenAPI)
├── Code quality tools (ESLint, Prettier, Husky)
└── Testing framework (Jest, Playwright)
```

**Deliverables:**
- [ ] Monorepo with all service stubs
- [ ] Local development running with `docker-compose up`
- [ ] CI/CD pipeline deploying to staging
- [ ] Base infrastructure provisioned
- [ ] Development documentation

---

### Phase 1: Core Platform Layer (4-5 weeks)

**Objective:** Build the foundational services that everything depends on.

```
Week 4-5: Identity & Authentication
├── Identity Service
│   ├── User model & CRUD
│   ├── Password hashing (Argon2)
│   ├── JWT generation & validation
│   ├── Refresh token rotation
│   ├── MFA (TOTP) implementation
│   ├── Session management (Redis)
│   ├── Password reset flow
│   └── Email verification
├── API Gateway
│   ├── Request routing
│   ├── JWT middleware
│   ├── Rate limiting (per tenant, per endpoint)
│   ├── Request logging
│   ├── CORS configuration
│   └── Request/Response validation
└── Frontend Auth
    ├── Login/Logout pages
    ├── MFA setup flow
    ├── Password reset pages
    └── Session management

Week 6-7: Multi-Tenancy & Vault
├── Tenant Service
│   ├── Tenant CRUD
│   ├── Schema provisioning
│   │   └── Dynamic schema creation on tenant signup
│   ├── Tenant settings management
│   └── Tenant status management
├── Vault Service
│   ├── HashiCorp Vault integration
│   ├── Tenant KEK management
│   ├── Envelope encryption implementation
│   ├── Secret CRUD operations
│   ├── Audit logging for secret access
│   └── Key rotation support
├── Database Layer
│   ├── Prisma schema setup
│   ├── Multi-tenant query middleware
│   ├── Row-Level Security policies
│   └── Migration tooling
└── API Gateway Enhancement
    ├── Tenant context resolver
    ├── Tenant-aware routing
    └── Cross-tenant protection

Week 8: Audit & Logging
├── Audit Service
│   ├── Event ingestion
│   ├── Elasticsearch integration
│   ├── Retention policies
│   └── Search API
├── Structured Logging
│   ├── Log format standardization
│   ├── PII masking
│   ├── Correlation IDs
│   └── Log shipping to ELK
└── Admin Dashboard v0.1
    ├── Login (Salis admins only)
    ├── Tenant list view
    ├── Tenant detail view
    └── Basic audit log viewer
```

**Deliverables:**
- [ ] User authentication working (login, logout, MFA)
- [ ] Multi-tenant schema isolation working
- [ ] Vault integration for secret storage
- [ ] Audit logging capturing all operations
- [ ] Admin can create and manage tenants

---

### Phase 2: Provider Integration Layer (4-5 weeks)

**Objective:** Build the provider gateway with adapter pattern and BYOK support.

```
Week 9-10: Provider Gateway Foundation
├── Provider Gateway Service
│   ├── Adapter interface definition
│   ├── Adapter factory pattern
│   ├── Adapter registry
│   ├── Request/Response normalization
│   ├── Error handling & retries
│   └── Circuit breaker pattern
├── Credential Management
│   ├── Credential encryption (BYOK flow)
│   ├── Credential validation
│   ├── Connection testing
│   └── Health check scheduling
├── Provider Catalog
│   ├── Seed provider catalog data
│   ├── Provider capability mapping
│   └── Credential schema per provider
└── First Adapters (start with 2-3)
    ├── Mock/Test Adapter (for testing)
    ├── Veriff Adapter (document/identity)
    └── OFAC Adapter (AML screening)

Week 11-12: Expand Adapters
├── Credit Bureau Adapters
│   ├── Equifax Adapter
│   ├── Experian Adapter
│   └── TransUnion Adapter
├── Additional Adapters
│   ├── Fingerprint (device)
│   ├── Resistant AI (document fraud)
│   └── MoneyThumb (bank statement)
├── Generic REST Adapter
│   └── For customer-added providers
└── Customer Dashboard v0.1
    ├── Login for tenant users
    ├── Provider configuration
    │   ├── View available providers
    │   ├── Add BYOK credentials
    │   ├── Test connection
    │   └── View connection status
    └── Basic provider health dashboard

Week 13: Testing & Documentation
├── Adapter Testing Suite
│   ├── Unit tests per adapter
│   ├── Integration tests with mocks
│   ├── Contract tests
│   └── Load testing
├── Sandbox Environment
│   ├── Mock responses per provider
│   ├── Configurable scenarios
│   └── Latency simulation
└── Documentation
    ├── Adapter development guide
    ├── Provider configuration guide
    └── API documentation
```

**Deliverables:**
- [ ] Provider gateway with 5+ adapters
- [ ] BYOK credential flow working end-to-end
- [ ] Credential encryption in Vault
- [ ] Connection testing functionality
- [ ] Sandbox mode with mock responses
- [ ] Customer can add their own provider credentials

---

### Phase 3: Orchestration Engine (4-5 weeks)

**Objective:** Build the workflow execution engine.

```
Week 14-15: Workflow Engine Core
├── Workflow Service
│   ├── Workflow CRUD
│   ├── Workflow validation
│   ├── Version management
│   ├── Workflow compiler
│   │   └── Convert visual definition to execution plan
│   └── Workflow templates
├── Orchestrator Engine
│   ├── Execution context management
│   ├── State machine implementation
│   ├── Step executor framework
│   │   ├── Provider check executor
│   │   ├── Condition evaluator
│   │   ├── Parallel executor
│   │   └── Delay executor
│   ├── State persistence (Redis)
│   ├── Retry logic
│   └── Timeout handling
└── Job Queue Integration
    ├── BullMQ setup
    ├── Worker processes
    └── Dead letter queue

Week 16-17: Workflow Builder UI
├── React Flow Integration
│   ├── Custom node components
│   ├── Custom edge components
│   ├── Node palette
│   ├── Canvas controls
│   └── Zoom/Pan
├── Property Panels
│   ├── Provider check configuration
│   ├── Condition builder
│   ├── Input/Output mapping
│   └── Validation feedback
├── Workflow Management
│   ├── Save/Load workflows
│   ├── Version history
│   ├── Duplicate workflow
│   └── Import/Export
└── Testing Features
    ├── Test run with mock data
    ├── Step-by-step execution
    └── Execution visualization

Week 18: Integration & Testing
├── End-to-End Flow
│   ├── API trigger → Orchestrator → Providers → Result
│   ├── Parallel execution
│   └── Conditional branching
├── Error Scenarios
│   ├── Provider timeout
│   ├── Provider error
│   ├── Network failure
│   └── Partial completion
└── Performance Testing
    ├── Concurrent execution
    ├── Memory profiling
    └── Latency measurement
```

**Deliverables:**
- [ ] Visual workflow builder functional
- [ ] Workflows can be created, saved, versioned
- [ ] Orchestrator executes workflows correctly
- [ ] Parallel and conditional execution working
- [ ] Retry and timeout handling robust
- [ ] API endpoint to trigger verification

---

### Phase 4: Decision Engine (3-4 weeks)

**Objective:** Build automated decisioning with configurable rules.

```
Week 19-20: Decision Engine Core
├── Decision Engine Service
│   ├── Rule evaluation engine
│   ├── Rule priority handling
│   ├── AND/OR/NOT operators
│   ├── Field path resolution (JSONPath)
│   ├── Comparison operators
│   │   ├── equals, not_equals
│   │   ├── greater_than, less_than
│   │   ├── contains, regex
│   │   └── in_list, not_in_list
│   ├── Risk score calculation
│   └── Decision output generation
├── Rule Management
│   ├── Rule CRUD
│   ├── Rule validation
│   ├── Rule testing (dry run)
│   └── Rule versioning
└── Integration with Orchestrator
    ├── Decision node in workflow
    ├── Pass context to decision engine
    └── Handle decision output

Week 21-22: Rule Builder UI
├── Rule Builder Component
│   ├── Condition builder (drag & drop)
│   ├── Nested conditions (AND/OR groups)
│   ├── Field picker
│   ├── Operator selector
│   ├── Value input (with validation)
│   └── Action configurator
├── Rule Management Pages
│   ├── Rule list
│   ├── Rule create/edit
│   ├── Rule testing interface
│   └── Rule activation toggle
├── Risk Score Configuration
│   ├── Signal weight editor
│   ├── Threshold configuration
│   └── Risk score visualization
└── Testing & Validation
    ├── Rule dry-run
    ├── Historical replay
    └── A/B testing support
```

**Deliverables:**
- [ ] Decision engine evaluates rules correctly
- [ ] Rule builder UI functional
- [ ] Risk score calculation working
- [ ] Rules can be tested with sample data
- [ ] Decision audit trail captured

---

### Phase 5: Case Management (3-4 weeks)

**Objective:** Build manual review workflow for flagged verifications.

```
Week 23-24: Case Management Core
├── Case Service
│   ├── Case CRUD
│   ├── Case number generation
│   ├── Assignment logic
│   │   ├── Round-robin
│   │   ├── Load-based
│   │   └── Manual
│   ├── Status transitions
│   ├── SLA tracking
│   ├── Case comments
│   └── Case attachments (S3)
├── Integration Points
│   ├── Auto-create case from decision engine
│   ├── Link case to verification
│   └── Case resolution updates verification
└── Notification Service
    ├── Email notifications
    ├── In-app notifications
    └── Notification preferences

Week 25-26: Case Management UI
├── Case List View
│   ├── Filterable table
│   ├── Status filters
│   ├── Assignment filters
│   ├── Priority indicators
│   └── SLA warnings
├── Case Detail View
│   ├── Verification summary
│   ├── Check results (with PII access control)
│   ├── Timeline/Activity
│   ├── Comments section
│   ├── Document viewer
│   └── Action buttons
├── Queue Management
│   ├── My cases
│   ├── Unassigned cases
│   ├── Team overview
│   └── SLA dashboard
└── Resolution Workflow
    ├── Decision actions (approve/deny/escalate)
    ├── Resolution notes
    ├── Re-verification trigger
    └── Audit trail
```

**Deliverables:**
- [ ] Cases automatically created for review-required decisions
- [ ] Cases can be assigned, worked, resolved
- [ ] Full case history and audit trail
- [ ] SLA tracking and alerts
- [ ] Notification system working

---

### Phase 6: API & Webhooks (2-3 weeks)

**Objective:** Complete external integration capabilities.

```
Week 27-28: Public API
├── Verification API
│   ├── POST /verifications (create)
│   ├── GET /verifications/:id (status)
│   ├── GET /verifications (list)
│   └── POST /verifications/:id/cancel
├── Workflow API
│   ├── GET /workflows (list)
│   └── GET /workflows/:id
├── API Key Management
│   ├── Create/Revoke keys
│   ├── Sandbox vs Production keys
│   ├── Permission scoping
│   └── Usage tracking
├── SDK Development
│   ├── TypeScript/JavaScript SDK
│   ├── Python SDK
│   └── SDK documentation
└── API Documentation
    ├── OpenAPI spec
    ├── Interactive playground
    └── Code examples

Week 28-29: Webhooks
├── Webhook Service
│   ├── Webhook CRUD
│   ├── Event subscription
│   ├── Payload signing (HMAC)
│   ├── Delivery with retries
│   ├── Delivery logging
│   └── Manual retry trigger
├── Webhook Events
│   ├── verification.created
│   ├── verification.completed
│   ├── verification.failed
│   ├── case.created
│   ├── case.resolved
│   └── Custom events
└── Webhook UI
    ├── Webhook configuration
    ├── Delivery history
    ├── Test webhook
    └── Event log
```

**Deliverables:**
- [ ] Public API documented and functional
- [ ] API keys with sandbox/production separation
- [ ] SDKs for major languages
- [ ] Webhooks with reliable delivery
- [ ] Webhook management UI

---

### Phase 7: Analytics & Polish (3-4 weeks)

**Objective:** Add analytics, reporting, and production readiness.

```
Week 30-31: Analytics
├── Analytics Service
│   ├── Event ingestion to ClickHouse
│   ├── Aggregation queries
│   ├── Time-series data
│   └── Export capabilities
├── Dashboard Widgets
│   ├── Verification volume over time
│   ├── Decision breakdown (approve/deny/review)
│   ├── Provider performance
│   ├── Average processing time
│   ├── Risk score distribution
│   └── Case resolution metrics
├── Reports
│   ├── Daily/Weekly/Monthly summaries
│   ├── Compliance reports
│   ├── Usage reports (for billing)
│   └── Export to CSV/PDF
└── Admin Analytics
    ├── Platform-wide metrics
    ├── Tenant comparison
    └── Provider reliability

Week 32-33: Production Readiness
├── Security Hardening
│   ├── Penetration testing
│   ├── Security audit
│   ├── OWASP compliance check
│   └── Vulnerability remediation
├── Performance Optimization
│   ├── Query optimization
│   ├── Caching strategy
│   ├── CDN setup
│   └── Load testing (1000+ RPS)
├── Compliance Documentation
│   ├── SOC 2 evidence collection
│   ├── Security policies
│   ├── Incident response plan
│   └── Data retention policies
├── Operations
│   ├── Runbooks
│   ├── Alert thresholds
│   ├── On-call rotation
│   └── Disaster recovery testing
└── Final Polish
    ├── UI/UX review
    ├── Error messages
    ├── Loading states
    ├── Empty states
    └── Help documentation
```

**Deliverables:**
- [ ] Analytics dashboards for tenants and admins
- [ ] Automated reports
- [ ] Security audit completed
- [ ] Load testing passing
- [ ] Documentation complete
- [ ] Production deployment checklist

---

## Part 7: Technical Specifications

### 7.1 API Specification (Key Endpoints)

```yaml
# Verification API
POST /api/v1/verifications
  Request:
    workflow_id: string
    external_id?: string
    subject:
      type: "individual" | "business"
      # For individual:
      first_name: string
      last_name: string
      ssn?: string
      dob?: string
      address?: Address
      # For business:
      business_name?: string
      ein?: string
    metadata?: Record<string, any>
  Response:
    id: string
    status: "pending" | "in_progress"
    created_at: string

GET /api/v1/verifications/:id
  Response:
    id: string
    external_id?: string
    status: "pending" | "in_progress" | "completed" | "failed" | "review_required"
    workflow_id: string
    final_decision?: "approved" | "denied" | "review"
    decision_reasons: string[]
    risk_score?: number
    checks: VerificationCheck[]
    case_id?: string
    created_at: string
    completed_at?: string

# Workflow API
GET /api/v1/workflows
  Response:
    workflows: Workflow[]
    pagination: Pagination

POST /api/v1/workflows
  Request:
    name: string
    description?: string
    definition: WorkflowDefinition
  Response:
    id: string
    version: 1

# Provider Configuration API (BYOK)
POST /api/v1/providers/:providerCode/config
  Request:
    name: string
    environment: "sandbox" | "production"
    is_byok: boolean
    credentials?: ProviderCredentials  # Only if BYOK
    config?: Record<string, any>
  Response:
    id: string
    provider_code: string
    name: string
    status: "active"

POST /api/v1/providers/:configId/test
  Response:
    success: boolean
    latency_ms: number
    error?: string

# Decision Rules API
POST /api/v1/rules
  Request:
    name: string
    priority: number
    conditions: RuleConditions
    action: RuleAction
  Response:
    id: string

# Cases API
GET /api/v1/cases
  Query:
    status?: string
    assigned_to?: string
    priority?: string
  Response:
    cases: Case[]
    pagination: Pagination

POST /api/v1/cases/:id/resolve
  Request:
    resolution: "approved" | "denied" | "escalated"
    notes?: string
  Response:
    id: string
    status: "resolved"

# Webhooks API
POST /api/v1/webhooks
  Request:
    name: string
    url: string
    events: string[]
    headers?: Record<string, string>
  Response:
    id: string
    secret: string  # For HMAC validation
```

### 7.2 Environment Configuration

```env
# .env.example for services

# ============ Application ============
NODE_ENV=development
PORT=3000
LOG_LEVEL=debug

# ============ Database ============
DATABASE_URL=postgresql://user:pass@localhost:5432/salis
DATABASE_POOL_SIZE=10

# ============ Redis ============
REDIS_URL=redis://localhost:6379
REDIS_TLS_ENABLED=false

# ============ Vault ============
VAULT_ADDR=http://localhost:8200
VAULT_TOKEN=dev-token
VAULT_MOUNT_PATH=secret

# ============ Elasticsearch ============
ELASTICSEARCH_URL=http://localhost:9200
ELASTICSEARCH_INDEX_PREFIX=salis

# ============ S3/MinIO ============
S3_ENDPOINT=http://localhost:9000
S3_ACCESS_KEY=minioadmin
S3_SECRET_KEY=minioadmin
S3_BUCKET=salis-documents
S3_REGION=us-east-1

# ============ JWT ============
JWT_SECRET=your-secret-key
JWT_EXPIRES_IN=1h
JWT_REFRESH_EXPIRES_IN=7d

# ============ Encryption ============
ENCRYPTION_MASTER_KEY=base64-encoded-32-byte-key

# ============ External Services ============
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=user
SMTP_PASS=pass

# ============ Feature Flags ============
FEATURE_MFA_ENABLED=true
FEATURE_BYOK_ENABLED=true
FEATURE_ANALYTICS_ENABLED=true
```

### 7.3 Project Structure

```
salis-platform/
├── .github/
│   └── workflows/
│       ├── ci.yml
│       ├── deploy-staging.yml
│       └── deploy-production.yml
├── apps/
│   ├── api-gateway/
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── middleware/
│   │   │   │   ├── auth.middleware.ts
│   │   │   │   ├── tenant.middleware.ts
│   │   │   │   └── rate-limit.middleware.ts
│   │   │   └── routes/
│   │   ├── test/
│   │   ├── Dockerfile
│   │   └── package.json
│   ├── admin-dashboard/
│   │   ├── app/
│   │   │   ├── (auth)/
│   │   │   ├── (dashboard)/
│   │   │   └── api/
│   │   ├── components/
│   │   ├── lib/
│   │   ├── public/
│   │   ├── next.config.js
│   │   └── package.json
│   └── customer-dashboard/
│       └── ... (similar structure)
├── services/
│   ├── identity-service/
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── identity.module.ts
│   │   │   ├── controllers/
│   │   │   │   ├── auth.controller.ts
│   │   │   │   └── users.controller.ts
│   │   │   ├── services/
│   │   │   │   ├── auth.service.ts
│   │   │   │   ├── users.service.ts
│   │   │   │   └── mfa.service.ts
│   │   │   ├── dto/
│   │   │   ├── entities/
│   │   │   └── guards/
│   │   ├── test/
│   │   ├── Dockerfile
│   │   └── package.json
│   ├── tenant-service/
│   ├── vault-service/
│   ├── workflow-service/
│   ├── orchestrator-engine/
│   ├── decision-engine/
│   ├── provider-gateway/
│   │   ├── src/
│   │   │   ├── adapters/
│   │   │   │   ├── base.adapter.ts
│   │   │   │   ├── equifax.adapter.ts
│   │   │   │   ├── veriff.adapter.ts
│   │   │   │   └── ... more adapters
│   │   │   ├── services/
│   │   │   │   ├── adapter-factory.ts
│   │   │   │   └── credential.service.ts
│   │   │   └── ...
│   │   └── ...
│   ├── case-service/
│   ├── audit-service/
│   ├── webhook-service/
│   └── analytics-service/
├── packages/
│   ├── ui/
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── button.tsx
│   │   │   │   ├── input.tsx
│   │   │   │   └── ...
│   │   │   └── index.ts
│   │   └── package.json
│   ├── workflow-editor/
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── Canvas.tsx
│   │   │   │   ├── NodePalette.tsx
│   │   │   │   ├── nodes/
│   │   │   │   │   ├── StartNode.tsx
│   │   │   │   │   ├── ProviderCheckNode.tsx
│   │   │   │   │   └── ...
│   │   │   │   └── PropertyPanel.tsx
│   │   │   └── index.ts
│   │   └── package.json
│   ├── rule-builder/
│   ├── api-client/
│   ├── database/
│   │   ├── prisma/
│   │   │   └── schema.prisma
│   │   └── src/
│   │       ├── config.ts       # Zod-based environment validator
│   │       ├── client.ts       # Hardened Prisma client with retry logic
│   │       └── index.ts        # Exports and multi-tenant context
│   └── shared/
│       ├── src/
│       │   ├── types/
│       │   ├── utils/
│       │   └── constants/
│       └── package.json
├── infrastructure/
│   ├── terraform/
│   │   ├── environments/
│   │   │   ├── staging/
│   │   │   └── production/
│   │   ├── modules/
│   │   │   ├── database/
│   │   │   ├── kubernetes/
│   │   │   ├── vault/
│   │   │   └── networking/
│   │   └── main.tf
│   ├── kubernetes/
│   │   ├── base/
│   │   └── overlays/
│   │       ├── staging/
│   │       └── production/
│   └── docker/
│       └── docker-compose.yml
├── docs/
│   ├── architecture/
│   ├── api/
│   ├── deployment/
│   └── development/
├── scripts/
│   ├── init-db.sh              # Database initialization (schema-only, no demo data)
│   ├── seed-demo.sh            # Optional demo data seeder (dev only)
│   ├── wait-for-db.ts          # Intelligent database wait utility
│   ├── diagnose-startup.sh     # Pre-flight startup diagnostics
│   └── kill-ports.sh           # Aggressive port cleanup utility
├── turbo.json
├── package.json
├── tsconfig.json
└── README.md
```

---

## Part 8: Cost Estimation

### 8.1 Infrastructure Costs (Monthly)

| Component | Staging | Production | Notes |
|-----------|---------|------------|-------|
| Kubernetes (EKS/GKE) | $150 | $800 | 3-node cluster prod |
| PostgreSQL (RDS/Cloud SQL) | $50 | $400 | Multi-AZ prod |
| Redis (ElastiCache) | $30 | $150 | Cluster mode prod |
| Elasticsearch | $100 | $500 | 3-node cluster prod |
| HashiCorp Vault | $50 | $200 | HA setup prod |
| S3/Storage | $20 | $100 | Depends on volume |
| Load Balancer | $20 | $50 | |
| VPN/Networking | $50 | $100 | |
| Monitoring (Datadog) | $0 | $500 | Per-host pricing |
| **Total** | **~$470** | **~$2,800** | |

### 8.2 Development Timeline Summary

| Phase | Duration | Cumulative |
|-------|----------|------------|
| Phase 0: Setup | 2-3 weeks | 3 weeks |
| Phase 1: Core Platform | 4-5 weeks | 8 weeks |
| Phase 2: Provider Layer | 4-5 weeks | 13 weeks |
| Phase 3: Orchestration | 4-5 weeks | 18 weeks |
| Phase 4: Decision Engine | 3-4 weeks | 22 weeks |
| Phase 5: Case Management | 3-4 weeks | 26 weeks |
| Phase 6: API & Webhooks | 2-3 weeks | 29 weeks |
| Phase 7: Analytics & Polish | 3-4 weeks | 33 weeks |

**Total: ~8 months** with a team of 4-6 engineers

### 8.3 Team Composition (Recommended)

| Role | Count | Focus |
|------|-------|-------|
| Tech Lead | 1 | Architecture, code review, technical decisions |
| Backend Engineer | 2 | Services, API, integrations |
| Frontend Engineer | 2 | Dashboards, workflow builder |
| DevOps/SRE | 1 | Infrastructure, CI/CD, security |
| QA Engineer | 1 | Testing, automation |
| Product Manager | 1 | Requirements, prioritization |

---

## Part 9: Risk Mitigation

### 9.1 Technical Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| Provider API changes | High | Adapter abstraction, version monitoring |
| Scale bottlenecks | High | Load testing early, horizontal design |
| Data breach | Critical | Encryption, auditing, pen testing |
| Vault single point of failure | High | HA setup, regular backups |
| Complex workflow execution | Medium | Extensive testing, state machine validation |

### 9.2 Security Checklist

- [ ] All PII encrypted at rest and in transit
- [ ] Tenant data isolation verified (pen test)
- [ ] API authentication robust (JWT, API keys)
- [ ] Rate limiting prevents abuse
- [ ] Audit logs capture all sensitive operations
- [ ] Secret rotation implemented
- [ ] Vulnerability scanning in CI/CD
- [ ] Incident response plan documented
- [ ] Regular security training for team

---

## Part 10: Next Steps

### Immediate Actions (Week 1)

1. **Finalize technology decisions** - Review and approve stack
2. **Set up monorepo** - Initialize with Turborepo
3. **Provision staging infrastructure** - Terraform + Kubernetes
4. **Create design system** - UI components library
5. **Define API contracts** - OpenAPI specifications
6. **Set up CI/CD** - GitHub Actions pipelines

### First Milestone Target (Week 8)

**MVP: Core Platform Running**
- User can sign up and log in (tenant admin)
- Salis admin can manage tenants
- Basic dashboard loads
- Database multi-tenancy working
- Vault storing test secrets

### Second Milestone Target (Week 18)

**Alpha: Verification Flow Working**
- Customer can configure BYOK provider
- Customer can create workflow (visual builder)
- Customer can trigger verification via API
- Orchestrator executes workflow
- Results returned via API

---

## Appendix A: Key Code Examples

### A.1 Tenant Middleware (NestJS)

```typescript
// middleware/tenant.middleware.ts
import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { TenantService } from '../services/tenant.service';

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(private tenantService: TenantService) {}

  async use(req: Request, res: Response, next: NextFunction) {
    // Extract tenant from JWT claims or API key
    const tenantId = req.user?.tenantId || req.headers['x-tenant-id'];
    
    if (!tenantId) {
      throw new UnauthorizedException('Tenant context required');
    }

    const tenant = await this.tenantService.findById(tenantId);
    if (!tenant || tenant.status !== 'active') {
      throw new ForbiddenException('Tenant not found or inactive');
    }

    // Set tenant context for this request
    req.tenant = tenant;
    
    // Set database search_path for this connection
    await this.tenantService.setTenantContext(tenant.id);

    next();
  }
}
```

### A.2 Vault Service (BYOK Encryption)

```typescript
// services/vault.service.ts
import { Injectable } from '@nestjs/common';
import Vault from 'node-vault';
import * as crypto from 'crypto';

@Injectable()
export class VaultService {
  private vault: Vault.client;

  constructor() {
    this.vault = Vault({
      endpoint: process.env.VAULT_ADDR,
      token: process.env.VAULT_TOKEN,
    });
  }

  async storeProviderCredentials(
    tenantId: string,
    providerId: string,
    credentials: Record<string, string>
  ): Promise<void> {
    // Get tenant's KEK (Key Encryption Key)
    const kekPath = `secret/data/tenants/${tenantId}/kek`;
    const kekResult = await this.vault.read(kekPath);
    const kek = Buffer.from(kekResult.data.data.key, 'base64');

    // Generate DEK (Data Encryption Key)
    const dek = crypto.randomBytes(32);

    // Encrypt credentials with DEK
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-gcm', dek, iv);
    const credentialsJson = JSON.stringify(credentials);
    const encrypted = Buffer.concat([
      cipher.update(credentialsJson, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    // Encrypt DEK with KEK
    const dekCipher = crypto.createCipheriv('aes-256-gcm', kek, iv);
    const encryptedDek = Buffer.concat([
      dekCipher.update(dek),
      dekCipher.final(),
    ]);
    const dekAuthTag = dekCipher.getAuthTag();

    // Store in Vault
    const credPath = `secret/data/tenants/${tenantId}/providers/${providerId}`;
    await this.vault.write(credPath, {
      data: {
        encrypted_credentials: Buffer.concat([iv, authTag, encrypted]).toString('base64'),
        encrypted_dek: Buffer.concat([iv, dekAuthTag, encryptedDek]).toString('base64'),
        algorithm: 'AES-256-GCM',
        key_version: 1,
      },
    });
  }

  async getProviderCredentials(
    tenantId: string,
    providerId: string
  ): Promise<Record<string, string>> {
    // Get encrypted data from Vault
    const credPath = `secret/data/tenants/${tenantId}/providers/${providerId}`;
    const credResult = await this.vault.read(credPath);
    const { encrypted_credentials, encrypted_dek } = credResult.data.data;

    // Get tenant's KEK
    const kekPath = `secret/data/tenants/${tenantId}/kek`;
    const kekResult = await this.vault.read(kekPath);
    const kek = Buffer.from(kekResult.data.data.key, 'base64');

    // Decrypt DEK
    const dekBuffer = Buffer.from(encrypted_dek, 'base64');
    const dekIv = dekBuffer.subarray(0, 16);
    const dekAuthTag = dekBuffer.subarray(16, 32);
    const encryptedDekData = dekBuffer.subarray(32);
    const dekDecipher = crypto.createDecipheriv('aes-256-gcm', kek, dekIv);
    dekDecipher.setAuthTag(dekAuthTag);
    const dek = Buffer.concat([
      dekDecipher.update(encryptedDekData),
      dekDecipher.final(),
    ]);

    // Decrypt credentials
    const credBuffer = Buffer.from(encrypted_credentials, 'base64');
    const credIv = credBuffer.subarray(0, 16);
    const credAuthTag = credBuffer.subarray(16, 32);
    const encryptedCredData = credBuffer.subarray(32);
    const credDecipher = crypto.createDecipheriv('aes-256-gcm', dek, credIv);
    credDecipher.setAuthTag(credAuthTag);
    const decrypted = Buffer.concat([
      credDecipher.update(encryptedCredData),
      credDecipher.final(),
    ]);

    return JSON.parse(decrypted.toString('utf8'));
  }
}
```

### A.3 Provider Adapter Example

```typescript
// adapters/equifax.adapter.ts
import { IProviderAdapter, NormalizedInput, NormalizedOutput, ProviderCredentials } from './base.adapter';
import axios from 'axios';

export class EquifaxAdapter implements IProviderAdapter {
  readonly providerCode = 'equifax';
  readonly supportedOperations = ['credit_report', 'identity_check', 'kyc'];

  async validateCredentials(creds: ProviderCredentials): Promise<boolean> {
    return !!(creds.api_key && creds.api_secret && creds.client_id);
  }

  async testConnection(creds: ProviderCredentials): Promise<{ success: boolean; latency: number }> {
    const start = Date.now();
    try {
      const token = await this.authenticate(creds);
      return { success: !!token, latency: Date.now() - start };
    } catch {
      return { success: false, latency: Date.now() - start };
    }
  }

  async execute(
    operation: string,
    input: NormalizedInput,
    credentials: ProviderCredentials,
    config: Record<string, any>
  ): Promise<NormalizedOutput> {
    const token = await this.authenticate(credentials);

    switch (operation) {
      case 'credit_report':
        return this.getCreditReport(token, input, config);
      case 'identity_check':
        return this.checkIdentity(token, input, config);
      default:
        throw new Error(`Unsupported operation: ${operation}`);
    }
  }

  private async authenticate(creds: ProviderCredentials): Promise<string> {
    const response = await axios.post(
      'https://api.equifax.com/v2/oauth/token',
      { grant_type: 'client_credentials' },
      {
        auth: {
          username: creds.client_id,
          password: creds.api_secret,
        },
      }
    );
    return response.data.access_token;
  }

  private async getCreditReport(
    token: string,
    input: NormalizedInput,
    config: Record<string, any>
  ): Promise<NormalizedOutput> {
    const response = await axios.post(
      'https://api.equifax.com/business/consumer-credit/v1/reports/credit-report',
      {
        consumers: {
          name: {
            firstName: input.first_name,
            lastName: input.last_name,
          },
          socialNum: input.ssn,
          dateOfBirth: input.dob,
          addresses: [
            {
              streetAddress: input.address.street,
              city: input.address.city,
              state: input.address.state,
              zip: input.address.zip,
            },
          ],
        },
      },
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    // Normalize response
    return {
      status: 'success',
      result_code: 'CREDIT_REPORT_RETRIEVED',
      data: {
        credit_score: response.data.creditScore,
        score_model: response.data.scoreModel,
        tradelines: response.data.tradelines?.length || 0,
        derogatory_items: response.data.derogatoryItems?.length || 0,
        inquiries: response.data.inquiries?.length || 0,
      },
      raw_response: response.data, // Encrypted before storage
    };
  }

  private async checkIdentity(
    token: string,
    input: NormalizedInput,
    config: Record<string, any>
  ): Promise<NormalizedOutput> {
    // Implementation...
    return { status: 'success', result_code: 'IDENTITY_VERIFIED', data: {} };
  }

  getInputSchema(operation: string): JSONSchema {
    // Return JSON Schema for input validation
    return {
      type: 'object',
      required: ['first_name', 'last_name', 'ssn'],
      properties: {
        first_name: { type: 'string' },
        last_name: { type: 'string' },
        ssn: { type: 'string', pattern: '^\\d{9}$' },
        dob: { type: 'string', format: 'date' },
        address: {
          type: 'object',
          properties: {
            street: { type: 'string' },
            city: { type: 'string' },
            state: { type: 'string' },
            zip: { type: 'string' },
          },
        },
      },
    };
  }

  getOutputSchema(operation: string): JSONSchema {
    return {
      type: 'object',
      properties: {
        credit_score: { type: 'number' },
        score_model: { type: 'string' },
        tradelines: { type: 'number' },
        derogatory_items: { type: 'number' },
        inquiries: { type: 'number' },
      },
    };
  }

  getCredentialSchema(): JSONSchema {
    return {
      type: 'object',
      required: ['api_key', 'api_secret', 'client_id'],
      properties: {
        api_key: { type: 'string', description: 'Equifax API Key' },
        api_secret: { type: 'string', description: 'Equifax API Secret' },
        client_id: { type: 'string', description: 'Equifax Client ID' },
      },
    };
  }
}
```

---

## Part 11: Development Operations

### 11.1 Database Initialization

The platform uses a **schema-only initialization** approach for production readiness:

```bash
# Initialize database (schema only, no demo data)
./scripts/init-db.sh

# Optional: Seed demo data for development
./scripts/seed-demo.sh
```

**Key Features:**
- Zod-based environment validation with fail-fast behavior
- Exponential backoff retry for database connections (1s, 2s, 4s, 8s, 16s)
- Schema-per-tenant isolation via `create_tenant_schema()` function
- Raw SQL initialization via Docker's init scripts (not Prisma migrations)

**Database Configuration (`packages/database/src/config.ts`):**
```typescript
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  DATABASE_URL: z.string().min(1).refine(url =>
    url.startsWith('postgresql://') || url.startsWith('postgres://')
  ),
  DATABASE_POOL_SIZE: z.coerce.number().min(1).max(100).default(10),
  DATABASE_CONNECTION_TIMEOUT: z.coerce.number().min(1000).default(10000),
  DATABASE_RETRY_ATTEMPTS: z.coerce.number().min(1).max(10).default(5),
  DATABASE_RETRY_DELAY: z.coerce.number().min(100).default(1000),
});
```

### 11.2 Startup Reliability

**Pre-flight Diagnostics:**
```bash
# Run before starting services
./scripts/diagnose-startup.sh
```

Checks performed:
1. `.env` file exists with required variables
2. Critical ports (3000-3011) are available
3. Shared packages are built (`packages/database/dist`, `packages/shared/dist`)
4. PostgreSQL container is healthy
5. Redis container is running (optional)

**Port Cleanup:**
```bash
# Kill zombie processes on service ports
./scripts/kill-ports.sh
```

### 11.3 NestJS Service Bootstrap Pattern

All services follow a standardized `main.ts` pattern (see `docs/templates/main.ts.template`):

```typescript
async function bootstrap() {
  const logger = new Logger('ServiceName');
  const startTime = Date.now();

  // 1. Wait for database BEFORE accepting requests
  await ensureConnected();

  // 2. Create NestJS application
  const app = await NestFactory.create(ServiceModule);

  // 3. Global configuration
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new ResponseTransformInterceptor());

  // 4. Graceful shutdown handlers
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

  // 5. Start listening
  await app.listen(port);
}
```

**Key Requirements:**
- Call `ensureConnected()` before `app.listen()` to prevent race conditions
- Use `GlobalExceptionFilter` for consistent error responses
- Use `ResponseTransformInterceptor` for consistent API response format
- Register SIGTERM/SIGINT handlers for graceful shutdown

### 11.4 Turbo Pipeline Configuration

The `turbo.json` ensures proper dependency ordering:

```json
{
  "pipeline": {
    "build": { "dependsOn": ["^build"], "outputs": ["dist/**", ".next/**"] },
    "dev": { "dependsOn": ["^build"], "cache": false, "persistent": true },
    "lint": { "dependsOn": ["^build"] },
    "test": { "dependsOn": ["build"], "outputs": ["coverage/**"] }
  }
}
```

**Key:** The `dev` task includes `"dependsOn": ["^build"]` to ensure shared packages are built before services start.

### 11.5 Environment Configuration

All services use a **single root `.env` file**. Service-specific `.env` files are prohibited.

**Required Variables:**
| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL connection string |
| `NODE_ENV` | `development`, `staging`, or `production` |
| `JWT_SECRET` | Secret for JWT signing |

**Optional Variables (with defaults):**
| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_POOL_SIZE` | 10 | Connection pool size |
| `DATABASE_RETRY_ATTEMPTS` | 5 | Connection retry attempts |
| `DATABASE_RETRY_DELAY` | 1000 | Base retry delay (ms) |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection |

### 11.6 Development Workflow

```bash
# 1. Start infrastructure
docker-compose up -d postgres redis

# 2. Run diagnostics
./scripts/diagnose-startup.sh

# 3. Initialize database (first time or after reset)
./scripts/init-db.sh

# 4. Optional: Seed demo data
./scripts/seed-demo.sh

# 5. Start services (packages build first automatically)
pnpm dev

# 6. If ports are blocked
./scripts/kill-ports.sh
```

### 11.7 Service Port Assignments

| Port | Service | Notes |
|------|---------|-------|
| 3000 | API Gateway | Main entry point |
| 3001 | Identity Service | Auth, users |
| 3002 | Workflow Service | Workflow CRUD |
| 3003 | Orchestrator Engine | Workflow execution |
| 3004 | Decision Engine | Rule evaluation |
| 3005 | Case Service | Manual review |
| 3011 | Provider Gateway | External providers |

---

*Document Version: 1.1*
*Last Updated: January 2025*
*Author: Salis Engineering Team*
