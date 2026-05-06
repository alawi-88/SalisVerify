-- =============================================================================
-- SALIS PLATFORM - DATABASE INITIALIZATION (SCHEMA ONLY)
-- =============================================================================
--
-- This script creates the database schema WITHOUT any demo/test data.
-- For development seeding, run: ./scripts/seed-demo.sh
--
-- Usage:
--   - Docker: Mounted at /docker-entrypoint-initdb.d/init.sql
--   - Manual: psql -U salis -d salis_dev -f init-db.sql
--
-- =============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================================================
-- PUBLIC SCHEMA (Shared Platform Data)
-- =============================================================================

-- Tenants table - Core registry of all customers
CREATE TABLE IF NOT EXISTS public.tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug VARCHAR(63) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    plan VARCHAR(50) NOT NULL DEFAULT 'starter',
    settings JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

COMMENT ON TABLE public.tenants IS 'Registry of all customer tenants';
COMMENT ON COLUMN public.tenants.slug IS 'URL-safe identifier used in APIs';
COMMENT ON COLUMN public.tenants.status IS 'active, suspended, trial, churned';
COMMENT ON COLUMN public.tenants.plan IS 'starter, professional, enterprise';

-- Workflow slugs - Global registry of public form endpoints
-- Ensures slug uniqueness across ALL tenants for security
CREATE TABLE IF NOT EXISTS public.workflow_slugs (
    slug VARCHAR(255) PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    workflow_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_slugs_tenant ON public.workflow_slugs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_workflow_slugs_workflow ON public.workflow_slugs(workflow_id);

COMMENT ON TABLE public.workflow_slugs IS 'Global registry of workflow endpoint slugs for public forms';
COMMENT ON COLUMN public.workflow_slugs.slug IS 'Globally unique endpoint slug (e.g., kyb-saudi)';
COMMENT ON COLUMN public.workflow_slugs.tenant_id IS 'Owner tenant of this workflow';
COMMENT ON COLUMN public.workflow_slugs.workflow_id IS 'Reference to the workflow in tenant schema';

-- Form slugs - Global registry of custom form endpoints
-- Ensures slug uniqueness across ALL tenants (separate from workflow slugs)
CREATE TABLE IF NOT EXISTS public.form_slugs (
    slug VARCHAR(255) PRIMARY KEY,
    tenant_id UUID NOT NULL,
    form_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_form_slugs_tenant ON public.form_slugs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_form_slugs_form ON public.form_slugs(form_id);

COMMENT ON TABLE public.form_slugs IS 'Global registry of custom form endpoint slugs';
COMMENT ON COLUMN public.form_slugs.slug IS 'Globally unique form slug (e.g., business-verification-form)';
COMMENT ON COLUMN public.form_slugs.tenant_id IS 'Owner tenant of this form';
COMMENT ON COLUMN public.form_slugs.form_id IS 'Reference to the form in tenant schema';

-- Form flow slugs - Global registry of form flow endpoints
-- Ensures slug uniqueness across ALL tenants (separate from form slugs and workflow slugs)
CREATE TABLE IF NOT EXISTS public.form_flow_slugs (
    slug VARCHAR(255) PRIMARY KEY,
    tenant_id UUID NOT NULL,
    form_flow_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_form_flow_slugs_tenant ON public.form_flow_slugs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_form_flow_slugs_form_flow ON public.form_flow_slugs(form_flow_id);

COMMENT ON TABLE public.form_flow_slugs IS 'Global registry of form flow endpoint slugs';
COMMENT ON COLUMN public.form_flow_slugs.slug IS 'Globally unique form flow slug (e.g., kyb-apply)';
COMMENT ON COLUMN public.form_flow_slugs.tenant_id IS 'Owner tenant of this form flow';
COMMENT ON COLUMN public.form_flow_slugs.form_flow_id IS 'Reference to the form flow in tenant schema';

-- Provider catalog - Platform-wide provider definitions
CREATE TABLE IF NOT EXISTS public.provider_catalog (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(100) NOT NULL,
    category VARCHAR(50) NOT NULL,
    description TEXT,
    logo_url VARCHAR(500),
    documentation_url VARCHAR(500),
    is_active BOOLEAN NOT NULL DEFAULT true,
    credential_schema JSONB NOT NULL DEFAULT '{}',
    api_config JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.provider_catalog IS 'Available verification providers';
COMMENT ON COLUMN public.provider_catalog.code IS 'Unique provider identifier (equifax, veriff, etc.)';
COMMENT ON COLUMN public.provider_catalog.category IS 'credit_bureau, identity, aml, fraud, etc.';
COMMENT ON COLUMN public.provider_catalog.credential_schema IS 'JSON schema for required credentials';

-- Provider check types - Operations supported by each provider
CREATE TABLE IF NOT EXISTS public.provider_check_types (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    provider_id UUID NOT NULL REFERENCES public.provider_catalog(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    input_fields JSONB NOT NULL DEFAULT '[]',
    rule_fields JSONB NOT NULL DEFAULT '[]',
    endpoint_config JSONB NOT NULL DEFAULT '{}',
    sample_response JSONB DEFAULT '{}',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(provider_id, code)
);

CREATE INDEX IF NOT EXISTS idx_provider_check_types_provider ON public.provider_check_types(provider_id);
CREATE INDEX IF NOT EXISTS idx_provider_check_types_code ON public.provider_check_types(provider_id, code);

COMMENT ON TABLE public.provider_check_types IS 'Check types/operations available per provider';
COMMENT ON COLUMN public.provider_check_types.input_fields IS 'Input field definitions for form generation';
COMMENT ON COLUMN public.provider_check_types.rule_fields IS 'Field definitions for rule builder UI';
COMMENT ON COLUMN public.provider_check_types.endpoint_config IS 'HTTP endpoint configuration (method, path, templates)';
COMMENT ON COLUMN public.provider_check_types.sample_response IS 'Example response for testing/docs';

-- Admin users - Salis platform administrators
CREATE TABLE IF NOT EXISTS public.admin_users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL DEFAULT 'platform_admin',
    is_active BOOLEAN NOT NULL DEFAULT true,
    mfa_enabled BOOLEAN NOT NULL DEFAULT false,
    mfa_secret VARCHAR(255),
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.admin_users IS 'Salis platform administrators';
COMMENT ON COLUMN public.admin_users.role IS 'super_admin, platform_admin, support_engineer, billing_admin, security_auditor';

-- Platform secrets - Encrypted API keys for platform services
CREATE TABLE IF NOT EXISTS public.platform_secrets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    key VARCHAR(100) UNIQUE NOT NULL,
    encrypted_value BYTEA NOT NULL,
    iv BYTEA NOT NULL,
    auth_tag BYTEA NOT NULL,
    description TEXT,
    category VARCHAR(50) NOT NULL DEFAULT 'api_key',
    created_by UUID REFERENCES public.admin_users(id),
    updated_by UUID REFERENCES public.admin_users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_platform_secrets_key ON public.platform_secrets(key) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_platform_secrets_category ON public.platform_secrets(category) WHERE deleted_at IS NULL;

COMMENT ON TABLE public.platform_secrets IS 'Encrypted storage for platform-level API keys (Groq, Anthropic, etc.)';

-- Platform secrets audit log
CREATE TABLE IF NOT EXISTS public.platform_secrets_audit (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    secret_id UUID REFERENCES public.platform_secrets(id),
    secret_key VARCHAR(100) NOT NULL,
    action VARCHAR(20) NOT NULL,
    actor_id UUID REFERENCES public.admin_users(id),
    actor_type VARCHAR(20) NOT NULL DEFAULT 'admin',
    ip_address VARCHAR(45),
    user_agent TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_secrets_audit_secret ON public.platform_secrets_audit(secret_id);
CREATE INDEX IF NOT EXISTS idx_platform_secrets_audit_created ON public.platform_secrets_audit(created_at DESC);

COMMENT ON TABLE public.platform_secrets_audit IS 'Audit trail for all secret operations';

-- Schema migrations tracking - records which migration files have been applied
-- Used by scripts/init-db.sh to detect and run pending migrations
CREATE TABLE IF NOT EXISTS public.schema_migrations (
    name VARCHAR(255) PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.schema_migrations IS 'Tracks applied migration files for idempotent schema updates';

-- =============================================================================
-- TENANT SCHEMA TEMPLATE FUNCTION
-- =============================================================================

-- Function to create a new tenant's schema with all required tables
CREATE OR REPLACE FUNCTION create_tenant_schema(tenant_id UUID, tenant_slug VARCHAR)
RETURNS void AS $$
DECLARE
    schema_name VARCHAR;
BEGIN
    schema_name := 'tenant_' || replace(tenant_id::text, '-', '_');

    -- Create schema
    EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I', schema_name);

    -- Users table
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.users (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            email VARCHAR(255) UNIQUE NOT NULL,
            password_hash VARCHAR(255),
            name VARCHAR(255) NOT NULL,
            role VARCHAR(50) DEFAULT ''viewer'',
            mfa_enabled BOOLEAN DEFAULT false,
            mfa_secret VARCHAR(255),
            last_login_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW(),
            deleted_at TIMESTAMPTZ
        )', schema_name);

    -- Provider configurations (BYOK credentials reference)
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.provider_configs (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            provider_code VARCHAR(50) NOT NULL,
            name VARCHAR(100) NOT NULL,
            environment VARCHAR(20) DEFAULT ''sandbox'',
            is_byok BOOLEAN DEFAULT false,
            vault_path VARCHAR(500),
            config JSONB DEFAULT ''{}'',
            status VARCHAR(20) DEFAULT ''active'',
            last_health_check TIMESTAMPTZ,
            health_status VARCHAR(20),
            created_by UUID,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )', schema_name);

    -- Workflows table
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.workflows (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            name VARCHAR(100) NOT NULL,
            description TEXT,
            status VARCHAR(20) DEFAULT ''draft'',
            is_default BOOLEAN DEFAULT false,
            definition JSONB NOT NULL DEFAULT ''{"steps": []}'',
            endpoint_slug VARCHAR(100),
            created_by UUID,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW(),
            deleted_at TIMESTAMPTZ
        )', schema_name);

    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS idx_%s_workflows_endpoint_slug ON %I.workflows(endpoint_slug) WHERE endpoint_slug IS NOT NULL AND deleted_at IS NULL',
        replace(tenant_id::text, '-', '_'), schema_name);

    -- Forms table (custom form builder)
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.forms (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            name VARCHAR(255) NOT NULL,
            slug VARCHAR(100) UNIQUE NOT NULL,
            description TEXT,
            status VARCHAR(20) DEFAULT ''draft'',
            config JSONB NOT NULL DEFAULT ''{}'',
            created_by UUID,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW(),
            deleted_at TIMESTAMPTZ
        )', schema_name);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_forms_status ON %I.forms(status) WHERE deleted_at IS NULL',
        replace(tenant_id::text, '-', '_'), schema_name);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_forms_slug ON %I.forms(slug) WHERE deleted_at IS NULL',
        replace(tenant_id::text, '-', '_'), schema_name);

    EXECUTE format('
        COMMENT ON TABLE %I.forms IS ''Custom forms with field bindings to workflows'';
        COMMENT ON COLUMN %I.forms.status IS ''draft, published, archived'';
        COMMENT ON COLUMN %I.forms.config IS ''Form configuration including sections, fields, bindings, visibility rules'';
    ', schema_name, schema_name, schema_name);

    -- Form flows table (multi-section forms with pipelines and decision rules)
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.form_flows (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            name VARCHAR(255) NOT NULL,
            description TEXT,
            slug VARCHAR(100) UNIQUE NOT NULL,
            config JSONB NOT NULL DEFAULT ''{}'',
            settings JSONB NOT NULL DEFAULT ''{}'',
            status VARCHAR(50) NOT NULL DEFAULT ''draft'',
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW(),
            deleted_at TIMESTAMPTZ
        )', schema_name);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_form_flows_status ON %I.form_flows(status) WHERE deleted_at IS NULL',
        replace(tenant_id::text, '-', '_'), schema_name);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_form_flows_slug ON %I.form_flows(slug) WHERE deleted_at IS NULL',
        replace(tenant_id::text, '-', '_'), schema_name);

    -- Form flow submissions (tracking form completion with pipeline results)
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.form_flow_submissions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            form_flow_id UUID NOT NULL REFERENCES %I.form_flows(id),
            status VARCHAR(50) NOT NULL DEFAULT ''in_progress'',
            current_section_id VARCHAR(255),
            section_states JSONB NOT NULL DEFAULT ''{}'',
            collected_data JSONB NOT NULL DEFAULT ''{}'',
            verification_ids JSONB DEFAULT ''[]'',
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )', schema_name, schema_name);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_form_flow_submissions_flow ON %I.form_flow_submissions(form_flow_id)',
        replace(tenant_id::text, '-', '_'), schema_name);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_form_flow_submissions_status ON %I.form_flow_submissions(status)',
        replace(tenant_id::text, '-', '_'), schema_name);

    -- Decision rules table
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.decision_rules (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            name VARCHAR(100) NOT NULL,
            description TEXT,
            workflow_id UUID,
            priority INT DEFAULT 0,
            is_active BOOLEAN DEFAULT true,
            conditions JSONB NOT NULL,
            action JSONB NOT NULL,
            created_by UUID,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW(),
            deleted_at TIMESTAMPTZ
        )', schema_name);

    -- Verifications table
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.verifications (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            external_id VARCHAR(100),
            workflow_id UUID,
            status VARCHAR(30) DEFAULT ''pending'',
            subject_type VARCHAR(20) NOT NULL,
            subject_data_encrypted BYTEA,
            subject_data_hash VARCHAR(64),
            final_decision VARCHAR(30),
            decision_reasons JSONB DEFAULT ''[]'',
            risk_score DECIMAL(5,2),
            metadata JSONB DEFAULT ''{}'',
            source VARCHAR(50),
            ip_address VARCHAR(45),
            started_at TIMESTAMPTZ,
            completed_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )', schema_name);

    -- Verification checks (individual provider results)
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.verification_checks (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            verification_id UUID NOT NULL REFERENCES %I.verifications(id) ON DELETE CASCADE,
            step_id VARCHAR(100) NOT NULL,
            provider_code VARCHAR(50) NOT NULL,
            check_type VARCHAR(50) NOT NULL,
            status VARCHAR(30) DEFAULT ''pending'',
            result_code VARCHAR(50),
            result_message TEXT,
            result_data JSONB DEFAULT ''{}'',
            latency_ms INT,
            retry_count INT DEFAULT 0,
            started_at TIMESTAMPTZ,
            completed_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )', schema_name, schema_name);

    -- Step executions with rule evaluation (V2)
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.step_executions (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            verification_id UUID NOT NULL,
            step_id VARCHAR(100) NOT NULL,
            step_index INT NOT NULL,
            provider_code VARCHAR(50) NOT NULL,
            check_type VARCHAR(50) NOT NULL,
            status VARCHAR(30) DEFAULT ''pending'',
            provider_result JSONB DEFAULT ''{}'',
            rule_evaluation JSONB DEFAULT NULL,
            decision VARCHAR(30),
            decision_reason TEXT,
            latency_ms INT,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            completed_at TIMESTAMPTZ
        )', schema_name);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_step_executions_verification ON %I.step_executions(verification_id)',
        replace(tenant_id::text, '-', '_'), schema_name);

    -- API keys for public API access
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.api_keys (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            name VARCHAR(100) NOT NULL,
            key_hash VARCHAR(255) UNIQUE NOT NULL,
            key_prefix VARCHAR(12) NOT NULL,
            environment VARCHAR(20) DEFAULT ''sandbox'',
            permissions JSONB DEFAULT ''["verification:create", "verification:read"]'',
            rate_limit INT DEFAULT 1000,
            last_used_at TIMESTAMPTZ,
            expires_at TIMESTAMPTZ,
            created_by UUID,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            revoked_at TIMESTAMPTZ
        )', schema_name);

    -- Cases for manual review (SET NULL on verification delete — cases outlive their parent for audit)
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.cases (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            case_number VARCHAR(20) UNIQUE NOT NULL,
            verification_id UUID REFERENCES %I.verifications(id) ON DELETE SET NULL,
            status VARCHAR(30) DEFAULT ''open'',
            priority VARCHAR(20) DEFAULT ''normal'',
            assigned_to UUID,
            resolution VARCHAR(50),
            resolution_notes TEXT,
            resolved_by UUID,
            resolved_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )', schema_name, schema_name);

    -- Verification notes for audit trail and manual review comments
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.verification_notes (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            verification_id UUID NOT NULL REFERENCES %I.verifications(id) ON DELETE CASCADE,
            author_id UUID,
            author_name VARCHAR(200),
            content TEXT NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )', schema_name, schema_name);

    -- Add override tracking columns to verifications (idempotent)
    EXECUTE format('ALTER TABLE %I.verifications ADD COLUMN IF NOT EXISTS original_decision VARCHAR(30)', schema_name);
    EXECUTE format('ALTER TABLE %I.verifications ADD COLUMN IF NOT EXISTS overridden_by UUID', schema_name);
    EXECUTE format('ALTER TABLE %I.verifications ADD COLUMN IF NOT EXISTS overridden_at TIMESTAMPTZ', schema_name);
    EXECUTE format('ALTER TABLE %I.verifications ADD COLUMN IF NOT EXISTS override_reason TEXT', schema_name);

    -- Webhook endpoints for tenant event notifications
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.webhook_endpoints (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            url TEXT NOT NULL,
            description TEXT,
            secret TEXT NOT NULL,
            events TEXT[] NOT NULL DEFAULT ''{}'',
            is_active BOOLEAN DEFAULT true,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )', schema_name);

    -- Webhook delivery log
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.webhook_deliveries (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            webhook_endpoint_id UUID NOT NULL REFERENCES %I.webhook_endpoints(id) ON DELETE CASCADE,
            event_type VARCHAR(100) NOT NULL,
            event_id VARCHAR(200),
            payload JSONB NOT NULL DEFAULT ''{}'',
            status VARCHAR(20) NOT NULL DEFAULT ''pending'',
            attempts INT DEFAULT 0,
            last_attempt_at TIMESTAMPTZ,
            next_retry_at TIMESTAMPTZ,
            response_status INT,
            response_body TEXT,
            error_message TEXT,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            completed_at TIMESTAMPTZ
        )', schema_name, schema_name);

    -- Audit logs for tenant activities
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.audit_logs (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            event_type VARCHAR(100) NOT NULL,
            event_category VARCHAR(50) NOT NULL,
            actor_type VARCHAR(20) NOT NULL,
            actor_id UUID,
            resource_type VARCHAR(50),
            resource_id UUID,
            action VARCHAR(50) NOT NULL,
            changes JSONB,
            metadata JSONB DEFAULT ''{}'',
            ip_address VARCHAR(45),
            created_at TIMESTAMPTZ DEFAULT NOW()
        )', schema_name);

    -- Create indexes
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_verifications_status ON %I.verifications(status)',
        replace(tenant_id::text, '-', '_'), schema_name);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_verifications_created ON %I.verifications(created_at DESC)',
        replace(tenant_id::text, '-', '_'), schema_name);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_verification_checks_vid ON %I.verification_checks(verification_id)',
        replace(tenant_id::text, '-', '_'), schema_name);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_decision_rules_workflow ON %I.decision_rules(workflow_id)',
        replace(tenant_id::text, '-', '_'), schema_name);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_api_keys_prefix ON %I.api_keys(key_prefix)',
        replace(tenant_id::text, '-', '_'), schema_name);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_audit_logs_created ON %I.audit_logs(created_at DESC)',
        replace(tenant_id::text, '-', '_'), schema_name);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_verification_notes_vid ON %I.verification_notes(verification_id)',
        replace(tenant_id::text, '-', '_'), schema_name);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_webhook_deliveries_eid ON %I.webhook_deliveries(webhook_endpoint_id)',
        replace(tenant_id::text, '-', '_'), schema_name);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_webhook_deliveries_status ON %I.webhook_deliveries(status)',
        replace(tenant_id::text, '-', '_'), schema_name);
    -- Dedup lookup: find recent verifications with same subject hash in same workflow
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_verifications_dedup ON %I.verifications(workflow_id, subject_data_hash, created_at DESC)',
        replace(tenant_id::text, '-', '_'), schema_name);

END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION create_tenant_schema IS 'Creates all tables for a new tenant in their isolated schema';

-- =============================================================================
-- SEED PROVIDER CATALOG (Required platform configuration)
-- =============================================================================
-- Note: This is platform configuration, not demo data. Providers are needed
-- for the system to function. This runs on every init but uses ON CONFLICT
-- to be idempotent.

INSERT INTO public.provider_catalog (code, name, category, description, credential_schema) VALUES
    ('equifax', 'Equifax', 'credit_bureau', 'Consumer credit reports and identity verification',
     '{"required": ["api_key", "api_secret", "client_id"]}'),
    ('experian', 'Experian', 'credit_bureau', 'Consumer and business credit reports',
     '{"required": ["username", "password", "subscriber_code"]}'),
    ('veriff', 'Veriff', 'identity', 'Document verification and facial recognition',
     '{"required": ["api_key", "api_secret"]}'),
    ('ofac', 'OFAC', 'aml', 'Sanctions and watchlist screening',
     '{"required": ["api_key"]}'),
    ('transunion', 'TransUnion', 'credit_bureau', 'Consumer credit reports',
     '{"required": ["api_key", "api_secret", "subscriber_id"]}'),
    ('mock_wathiq', 'Mock Wathiq (Testing)', 'business_registry', 'Saudi Commercial Registry mock provider for testing',
     '{"required": ["api_key"]}'),
    ('phone_numbers', 'Phone Verification', 'identity', 'Phone number verification and validation',
     '{"required": ["api_key"]}'),
    ('mock_saudi_cr', 'Mock Saudi CR (Testing)', 'business_registry', 'Saudi Commercial Registry mock with UBO lookup',
     '{"required": ["api_key"]}'),
    ('mock_saudi_credit', 'Mock Saudi Credit Bureau (Testing)', 'credit_bureau', 'Saudi Credit Bureau mock provider',
     '{"required": ["api_key"]}'),
    ('mock_saudi_screening', 'Mock Saudi Screening (Testing)', 'aml', 'Saudi sanctions and PEP screening mock',
     '{"required": ["api_key"]}')
ON CONFLICT (code) DO UPDATE SET
    name = EXCLUDED.name,
    category = EXCLUDED.category,
    description = EXCLUDED.description,
    credential_schema = EXCLUDED.credential_schema;

-- Set api_config for mock providers (uses local Docker URLs for development)
-- In staging/production, update these URLs via the admin dashboard or direct SQL
UPDATE public.provider_catalog SET api_config = '{
    "providerCode": "mock_wathiq",
    "providerName": "Mock Wathiq (Testing)",
    "baseUrl": "http://localhost:3020/wathiq",
    "auth": {"type": "api_key", "location": "header", "keyName": "x-api-key"},
    "timeout": 30000,
    "retry": {"maxAttempts": 2, "delayMs": 1000, "backoffMultiplier": 2},
    "checkTypes": {
        "info": {"method": "GET", "path": "/info/{crNumber}", "inputFields": [{"key": "crNumber", "required": true}]},
        "fullinfo": {"method": "GET", "path": "/fullinfo/{crNumber}", "inputFields": [{"key": "crNumber", "required": true}]},
        "status": {"method": "GET", "path": "/status/{crNumber}", "inputFields": [{"key": "crNumber", "required": true}]},
        "owners": {"method": "GET", "path": "/owners/{crNumber}", "inputFields": [{"key": "crNumber", "required": true}]},
        "managers": {"method": "GET", "path": "/managers/{crNumber}", "inputFields": [{"key": "crNumber", "required": true}]}
    }
}'::jsonb WHERE code = 'mock_wathiq';

UPDATE public.provider_catalog SET api_config = '{
    "providerCode": "phone_numbers",
    "providerName": "Phone Verification (Veriphone Mock)",
    "baseUrl": "http://localhost:3020/veriphone",
    "auth": {"type": "api_key", "location": "header", "keyName": "x-api-key"},
    "timeout": 15000,
    "retry": {"maxAttempts": 2, "delayMs": 1000, "backoffMultiplier": 2},
    "checkTypes": {
        "verify": {"method": "GET", "path": "/v2/verify", "inputFields": [{"key": "phone", "required": true}, {"key": "default_country", "required": false}]}
    }
}'::jsonb WHERE code = 'phone_numbers';

-- Seed check types for each provider (with rule fields for decision engine)
-- Equifax
INSERT INTO public.provider_check_types (provider_id, code, name, description, rule_fields, sample_response)
SELECT p.id, ct.code, ct.name, ct.description, ct.rule_fields::jsonb, ct.sample_response::jsonb
FROM public.provider_catalog p
CROSS JOIN (VALUES
    ('equifax', 'credit_report', 'Credit Report', 'Full consumer credit report with score',
     '[
        {"path": "creditScore", "label": "Credit Score", "type": "number", "description": "FICO credit score (300-850)"},
        {"path": "tradelines", "label": "Tradelines Count", "type": "number", "description": "Number of credit accounts"},
        {"path": "delinquentAccounts", "label": "Delinquent Accounts", "type": "number", "description": "Accounts past due"},
        {"path": "publicRecords", "label": "Public Records", "type": "number", "description": "Bankruptcies, liens, judgments"},
        {"path": "inquiries", "label": "Recent Inquiries", "type": "number", "description": "Credit inquiries in last 6 months"},
        {"path": "creditUtilization", "label": "Credit Utilization %", "type": "number", "description": "Percentage of available credit used"}
     ]',
     '{"creditScore": 720, "tradelines": 12, "delinquentAccounts": 0, "publicRecords": 0, "inquiries": 2, "creditUtilization": 28}'),
    ('equifax', 'identity_check', 'Identity Verification', 'Verify consumer identity against credit file',
     '[
        {"path": "identityVerified", "label": "Identity Verified", "type": "boolean", "description": "Identity verification passed"},
        {"path": "nameMatch", "label": "Name Match", "type": "boolean", "description": "Name matches credit file"},
        {"path": "ssnMatch", "label": "SSN Match", "type": "boolean", "description": "SSN matches credit file"},
        {"path": "matchScore", "label": "Match Score", "type": "number", "description": "Identity match confidence 0-100"}
     ]',
     '{"identityVerified": true, "nameMatch": true, "ssnMatch": true, "matchScore": 95}')
) AS ct(provider_code, code, name, description, rule_fields, sample_response)
WHERE p.code = ct.provider_code
ON CONFLICT (provider_id, code) DO UPDATE SET rule_fields = EXCLUDED.rule_fields, sample_response = EXCLUDED.sample_response;

-- Experian
INSERT INTO public.provider_check_types (provider_id, code, name, description, rule_fields, sample_response)
SELECT p.id, ct.code, ct.name, ct.description, ct.rule_fields::jsonb, ct.sample_response::jsonb
FROM public.provider_catalog p
CROSS JOIN (VALUES
    ('experian', 'credit_report', 'Credit Report', 'Consumer credit report with Experian score',
     '[
        {"path": "creditScore", "label": "Credit Score", "type": "number", "description": "Experian credit score"},
        {"path": "riskClass", "label": "Risk Class", "type": "string", "description": "Risk classification (A-F)"},
        {"path": "debtToIncomeRatio", "label": "DTI Ratio %", "type": "number", "description": "Debt to income percentage"}
     ]',
     '{"creditScore": 715, "riskClass": "B", "debtToIncomeRatio": 32}'),
    ('experian', 'business_report', 'Business Credit Report', 'Business credit and financial data',
     '[
        {"path": "businessScore", "label": "Business Score", "type": "number", "description": "Business credit score (0-100)"},
        {"path": "yearsInBusiness", "label": "Years in Business", "type": "number", "description": "Company age"},
        {"path": "paymentTrend", "label": "Payment Trend", "type": "string", "description": "Payment behavior trend"}
     ]',
     '{"businessScore": 78, "yearsInBusiness": 12, "paymentTrend": "stable"}')
) AS ct(provider_code, code, name, description, rule_fields, sample_response)
WHERE p.code = ct.provider_code
ON CONFLICT (provider_id, code) DO UPDATE SET rule_fields = EXCLUDED.rule_fields, sample_response = EXCLUDED.sample_response;

-- Veriff
INSERT INTO public.provider_check_types (provider_id, code, name, description, rule_fields, sample_response)
SELECT p.id, ct.code, ct.name, ct.description, ct.rule_fields::jsonb, ct.sample_response::jsonb
FROM public.provider_catalog p
CROSS JOIN (VALUES
    ('veriff', 'document_verification', 'Document Verification', 'Verify identity documents',
     '[
        {"path": "verified", "label": "Document Verified", "type": "boolean", "description": "Document verification passed"},
        {"path": "documentType", "label": "Document Type", "type": "string", "description": "passport, drivers_license, id_card"},
        {"path": "documentExpired", "label": "Document Expired", "type": "boolean", "description": "Document has expired"},
        {"path": "confidenceScore", "label": "Confidence Score", "type": "number", "description": "Verification confidence 0-100"}
     ]',
     '{"verified": true, "documentType": "passport", "documentExpired": false, "confidenceScore": 98}'),
    ('veriff', 'face_match', 'Face Match', 'Match selfie to document photo',
     '[
        {"path": "faceMatch", "label": "Face Match", "type": "boolean", "description": "Selfie matches document photo"},
        {"path": "faceMatchScore", "label": "Face Match Score", "type": "number", "description": "Match confidence 0-100"},
        {"path": "livenessCheck", "label": "Liveness Check", "type": "boolean", "description": "Liveness detection passed"},
        {"path": "spoofAttempt", "label": "Spoof Attempt", "type": "boolean", "description": "Attempted to use photo/video"}
     ]',
     '{"faceMatch": true, "faceMatchScore": 94, "livenessCheck": true, "spoofAttempt": false}')
) AS ct(provider_code, code, name, description, rule_fields, sample_response)
WHERE p.code = ct.provider_code
ON CONFLICT (provider_id, code) DO UPDATE SET rule_fields = EXCLUDED.rule_fields, sample_response = EXCLUDED.sample_response;

-- OFAC
INSERT INTO public.provider_check_types (provider_id, code, name, description, rule_fields, sample_response)
SELECT p.id, ct.code, ct.name, ct.description, ct.rule_fields::jsonb, ct.sample_response::jsonb
FROM public.provider_catalog p
CROSS JOIN (VALUES
    ('ofac', 'aml_screening', 'AML Screening', 'Screen against sanctions and watchlists',
     '[
        {"path": "watchlistMatch", "label": "Watchlist Match", "type": "boolean", "description": "Found on sanctions watchlist"},
        {"path": "matchScore", "label": "Match Score", "type": "number", "description": "Match confidence 0-100"},
        {"path": "pepMatch", "label": "PEP Match", "type": "boolean", "description": "Politically exposed person match"},
        {"path": "riskLevel", "label": "Risk Level", "type": "string", "description": "low, medium, high, critical"}
     ]',
     '{"watchlistMatch": false, "matchScore": 0, "pepMatch": false, "riskLevel": "low"}'),
    ('ofac', 'pep_check', 'PEP Check', 'Politically Exposed Person screening',
     '[
        {"path": "isPep", "label": "Is PEP", "type": "boolean", "description": "Person is politically exposed"},
        {"path": "pepLevel", "label": "PEP Level", "type": "string", "description": "tier1, tier2, tier3, rca"},
        {"path": "relatedToPep", "label": "Related to PEP", "type": "boolean", "description": "Close associate of PEP"}
     ]',
     '{"isPep": false, "pepLevel": null, "relatedToPep": false}')
) AS ct(provider_code, code, name, description, rule_fields, sample_response)
WHERE p.code = ct.provider_code
ON CONFLICT (provider_id, code) DO UPDATE SET rule_fields = EXCLUDED.rule_fields, sample_response = EXCLUDED.sample_response;

-- TransUnion
INSERT INTO public.provider_check_types (provider_id, code, name, description, rule_fields, sample_response)
SELECT p.id, ct.code, ct.name, ct.description, ct.rule_fields::jsonb, ct.sample_response::jsonb
FROM public.provider_catalog p
CROSS JOIN (VALUES
    ('transunion', 'credit_report', 'Credit Report', 'Consumer credit report with VantageScore',
     '[
        {"path": "creditScore", "label": "Credit Score", "type": "number", "description": "VantageScore (300-850)"},
        {"path": "collections", "label": "Collections", "type": "number", "description": "Accounts in collections"},
        {"path": "latePayments90", "label": "90+ Day Late", "type": "number", "description": "Accounts 90+ days past due"},
        {"path": "fraudAlert", "label": "Fraud Alert", "type": "boolean", "description": "Active fraud alert on file"}
     ]',
     '{"creditScore": 705, "collections": 0, "latePayments90": 0, "fraudAlert": false}'),
    ('transunion', 'identity_check', 'Identity Verification', 'Verify consumer identity',
     '[
        {"path": "identityVerified", "label": "Identity Verified", "type": "boolean", "description": "Identity verification passed"},
        {"path": "identityScore", "label": "Identity Score", "type": "number", "description": "Verification confidence 0-100"},
        {"path": "ssnValid", "label": "SSN Valid", "type": "boolean", "description": "SSN is valid and not deceased"}
     ]',
     '{"identityVerified": true, "identityScore": 92, "ssnValid": true}')
) AS ct(provider_code, code, name, description, rule_fields, sample_response)
WHERE p.code = ct.provider_code
ON CONFLICT (provider_id, code) DO UPDATE SET rule_fields = EXCLUDED.rule_fields, sample_response = EXCLUDED.sample_response;

-- =============================================================================
-- DONE - Schema initialization complete
-- =============================================================================
-- Note: No demo tenant or test data is created.
-- For development, run: ./scripts/seed-demo.sh
