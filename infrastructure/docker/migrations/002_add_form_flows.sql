-- =============================================================================
-- Migration 002: Add form_flows and form_flow_submissions tables
-- =============================================================================
--
-- This migration adds form flow support to the Salis Platform:
--   1. Creates public.form_flow_slugs for global slug uniqueness
--   2. Adds form_flows + form_flow_submissions to ALL existing tenant schemas
--   3. Fixes verification_ids column type if it was created as text[] (should be jsonb)
--   4. Updates create_tenant_schema() so new tenants get these tables automatically
--   5. Adds mock provider catalog entries with correct ProviderApiConfig format
--
-- This migration is IDEMPOTENT - safe to run multiple times.
--
-- Usage:
--   Local:   ./scripts/init-db.sh (runs automatically)
--   Staging: psql $DATABASE_URL < infrastructure/docker/migrations/002_add_form_flows.sql
--

-- =============================================================================
-- 1. Public schema: form_flow_slugs table
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.form_flow_slugs (
    slug VARCHAR(255) PRIMARY KEY,
    tenant_id UUID NOT NULL,
    form_flow_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_form_flow_slugs_tenant ON public.form_flow_slugs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_form_flow_slugs_form_flow ON public.form_flow_slugs(form_flow_id);

-- =============================================================================
-- 2. Add form_flows + form_flow_submissions to all existing tenant schemas
-- =============================================================================

DO $$
DECLARE
    schema_name TEXT;
    tenant_id_str TEXT;
BEGIN
    FOR schema_name IN
        SELECT nspname FROM pg_namespace WHERE nspname LIKE 'tenant_%'
    LOOP
        -- Extract tenant ID portion for index naming (e.g., tenant_00000000_0000_... -> 00000000_0000_...)
        tenant_id_str := substring(schema_name FROM 8);

        -- Create form_flows table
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
            tenant_id_str, schema_name);

        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_form_flows_slug ON %I.form_flows(slug) WHERE deleted_at IS NULL',
            tenant_id_str, schema_name);

        -- Create form_flow_submissions table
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
            tenant_id_str, schema_name);

        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_form_flow_submissions_status ON %I.form_flow_submissions(status)',
            tenant_id_str, schema_name);

        -- Fix verification_ids if it was created as text[] instead of jsonb
        -- (This handles cases where the table was manually created with the wrong type)
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = schema_name
              AND table_name = 'form_flow_submissions'
              AND column_name = 'verification_ids'
              AND data_type = 'ARRAY'
        ) THEN
            EXECUTE format('ALTER TABLE %I.form_flow_submissions ALTER COLUMN verification_ids DROP DEFAULT', schema_name);
            EXECUTE format('ALTER TABLE %I.form_flow_submissions ALTER COLUMN verification_ids TYPE jsonb USING to_jsonb(verification_ids)', schema_name);
            EXECUTE format('ALTER TABLE %I.form_flow_submissions ALTER COLUMN verification_ids SET DEFAULT ''[]''::jsonb', schema_name);
            RAISE NOTICE 'Fixed verification_ids column type in schema: %', schema_name;
        END IF;

        RAISE NOTICE 'Added form_flows tables to schema: %', schema_name;
    END LOOP;
END $$;

-- =============================================================================
-- 3. Update create_tenant_schema() function
-- =============================================================================
-- Re-create the function so NEW tenants get form_flows tables automatically.
-- This is a CREATE OR REPLACE — it updates the existing function in place.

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
            verification_id UUID NOT NULL,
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
        )', schema_name);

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

    -- Cases for manual review
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.cases (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            case_number VARCHAR(20) UNIQUE NOT NULL,
            verification_id UUID,
            status VARCHAR(30) DEFAULT ''open'',
            priority VARCHAR(20) DEFAULT ''normal'',
            assigned_to UUID,
            resolution VARCHAR(50),
            resolution_notes TEXT,
            resolved_by UUID,
            resolved_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )', schema_name);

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

END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- 4. Add mock provider catalog entries
-- =============================================================================

INSERT INTO public.provider_catalog (code, name, category, description, credential_schema) VALUES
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

-- =============================================================================
-- 5. Set api_config for mock providers (ProviderApiConfig format)
-- =============================================================================
-- Uses localhost:3020 for local development.
-- For staging/production, override baseUrl via admin dashboard or direct SQL:
--   UPDATE public.provider_catalog SET api_config = jsonb_set(api_config, '{baseUrl}',
--     '"http://salismock-providers.railway.internal:3020/wathiq"') WHERE code = 'mock_wathiq';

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

-- =============================================================================
-- Verify the migration
-- =============================================================================
SELECT
    schemaname,
    tablename
FROM pg_tables
WHERE tablename IN ('form_flows', 'form_flow_submissions', 'form_flow_slugs')
ORDER BY schemaname, tablename;
