-- ============================================================================
-- Complete KYB Verification Setup Script
-- ============================================================================
--
-- This script sets up everything needed for KYB verification:
-- 1. Creates the mock_wathiq provider in the catalog
-- 2. Configures the provider for the test tenant
-- 3. Creates the KYB verification form flow
--
-- Run this single script to set up the complete KYB verification system.
--
-- Usage:
--   psql -U postgres -d salis -f seed-kyb-complete.sql
--
-- Test CR Numbers:
--   - 7013995753: Active (APPROVE)
--   - 0000123456: Not Found (DENY)
--   - 9999123456: Expired (DENY)
--   - 8888123456: Cancelled (DENY)
--   - 7777123456: Under Review (REVIEW)
-- ============================================================================

-- ============================================================================
-- Step 1: Create Mock Wathiq Provider in Catalog
-- ============================================================================

-- Delete existing mock_wathiq provider and check types (for clean re-run)
DELETE FROM public.provider_check_types WHERE provider_id IN (SELECT id FROM public.provider_catalog WHERE code = 'mock_wathiq');
DELETE FROM public.provider_catalog WHERE code = 'mock_wathiq';

-- Insert Mock Wathiq provider
INSERT INTO public.provider_catalog (
  id,
  code,
  name,
  category,
  description,
  is_active,
  api_config,
  credential_schema,
  created_at,
  updated_at
) VALUES (
  'mock-wathiq-provider-00001',
  'mock_wathiq',
  'Mock Wathiq (Testing)',
  'government',
  'Mock Saudi Commercial Registry (Wathiq) API for testing. Connects to local mock server.',
  true,
  '{
    "baseUrl": "http://localhost:3020/wathiq",
    "auth": {
      "type": "api_key",
      "location": "header",
      "keyName": "apiKey",
      "valueTemplate": "{{api_key}}"
    },
    "timeout": 10000,
    "retry": {
      "maxAttempts": 3,
      "delayMs": 500,
      "backoffMultiplier": 2
    },
    "checkTypes": {
      "info": {
        "method": "GET",
        "path": "/info/{id}"
      },
      "fullinfo": {
        "method": "GET",
        "path": "/fullinfo/{id}"
      },
      "status": {
        "method": "GET",
        "path": "/status/{id}"
      }
    }
  }'::jsonb,
  '{
    "required": ["api_key"],
    "properties": {
      "api_key": {
        "type": "password",
        "label": "API Key",
        "secret": true,
        "helpText": "For mock server, any non-empty value will work"
      }
    }
  }'::jsonb,
  NOW(),
  NOW()
);

-- Insert check types for mock_wathiq
INSERT INTO public.provider_check_types (
  provider_id,
  code,
  name,
  description,
  is_active,
  input_fields,
  rule_fields,
  endpoint_config,
  sample_response,
  created_at,
  updated_at
)
SELECT
  p.id,
  'fullinfo',
  'CR Full Details',
  'Full commercial registration with contact info, parties, capital',
  true,
  '[{"name": "id", "label": "CR National Number", "type": "text", "required": true, "placeholder": "7013995753"}]'::jsonb,
  '[
    {"path": "step.data.crNationalNumber", "type": "string", "label": "CR National Number"},
    {"path": "step.data.crNumber", "type": "string", "label": "CR Number"},
    {"path": "step.data.name", "type": "string", "label": "Business Name"},
    {"path": "step.data.status.id", "type": "number", "label": "Status ID"},
    {"path": "step.data.status.name", "type": "string", "label": "Status Name"},
    {"path": "step.data.crCapital", "type": "number", "label": "Capital"},
    {"path": "step.data.headquarterCityName", "type": "string", "label": "City"},
    {"path": "step.data.inLiquidationProcess", "type": "boolean", "label": "In Liquidation"}
  ]'::jsonb,
  '{"method": "GET", "path": "/fullinfo/{id}"}'::jsonb,
  '{
    "name": "شركة نقطة انسيابية لتقنية المعلومات",
    "isMain": true,
    "status": {"id": 1, "name": "نشط"},
    "crNumber": "2052100339",
    "crCapital": 25000,
    "crNationalNumber": "7013995753",
    "headquarterCityName": "الرياض",
    "inLiquidationProcess": false,
    "entityType": {"formName": "ذات مسؤولية محدودة"},
    "issueDateGregorian": "2016-01-13"
  }'::jsonb,
  NOW(),
  NOW()
FROM public.provider_catalog p
WHERE p.code = 'mock_wathiq'
ON CONFLICT (provider_id, code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  rule_fields = EXCLUDED.rule_fields,
  sample_response = EXCLUDED.sample_response,
  updated_at = NOW();

RAISE NOTICE 'Step 1: Mock Wathiq provider created in catalog';

-- ============================================================================
-- Step 2: Ensure Test Tenant Exists
-- ============================================================================

INSERT INTO public.tenants (id, slug, name, status, plan)
VALUES ('test-tenant-123', 'test-tenant', 'Test Tenant', 'active', 'enterprise')
ON CONFLICT (id) DO NOTHING;

-- Create tenant schema if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'tenant_test_tenant_123') THEN
        CREATE SCHEMA tenant_test_tenant_123;

        -- Create necessary tables in tenant schema
        CREATE TABLE IF NOT EXISTS tenant_test_tenant_123.form_flows (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            name VARCHAR(255) NOT NULL,
            description TEXT,
            slug VARCHAR(255) UNIQUE NOT NULL,
            definition JSONB NOT NULL DEFAULT '{}'::jsonb,
            is_published BOOLEAN NOT NULL DEFAULT false,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS tenant_test_tenant_123.form_flow_submissions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            form_flow_id UUID NOT NULL,
            status VARCHAR(50) NOT NULL DEFAULT 'in_progress',
            current_section_id VARCHAR(255),
            section_states JSONB NOT NULL DEFAULT '{}'::jsonb,
            collected_data JSONB NOT NULL DEFAULT '{}'::jsonb,
            verification_ids TEXT[] DEFAULT '{}',
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS tenant_test_tenant_123.provider_configs (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            provider_code VARCHAR(100) NOT NULL,
            name VARCHAR(255) NOT NULL,
            environment VARCHAR(50) NOT NULL DEFAULT 'sandbox',
            is_byok BOOLEAN NOT NULL DEFAULT true,
            vault_path VARCHAR(500),
            status VARCHAR(50) NOT NULL DEFAULT 'active',
            health_status VARCHAR(50) DEFAULT 'unknown',
            last_health_check TIMESTAMP WITH TIME ZONE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            UNIQUE(provider_code, environment)
        );
    END IF;
END $$;

RAISE NOTICE 'Step 2: Test tenant and schema ensured';

-- ============================================================================
-- Step 3: Configure Provider for Tenant
-- ============================================================================

-- Configure mock_wathiq provider for the test tenant
INSERT INTO tenant_test_tenant_123.provider_configs (
    id,
    provider_code,
    name,
    environment,
    is_byok,
    vault_path,
    status,
    health_status,
    created_at,
    updated_at
) VALUES (
    gen_random_uuid(),
    'mock_wathiq',
    'Mock Wathiq for Testing',
    'sandbox',
    false, -- Not using BYOK for mock
    NULL,
    'active',
    'healthy',
    NOW(),
    NOW()
) ON CONFLICT (provider_code, environment) DO UPDATE SET
    name = EXCLUDED.name,
    status = 'active',
    health_status = 'healthy',
    updated_at = NOW();

RAISE NOTICE 'Step 3: Provider configured for tenant';

-- ============================================================================
-- Step 4: Create KYB Verification Form Flow
-- ============================================================================

DO $$
DECLARE
    v_form_flow_id UUID := gen_random_uuid();
    v_pipeline_id UUID := gen_random_uuid();
    v_form_flow_json JSONB;
BEGIN
    -- Build the complete form flow JSON
    v_form_flow_json := jsonb_build_object(
        'id', v_form_flow_id::text,
        'tenantId', 'test-tenant-123',
        'name', 'KYB Business Verification',
        'description', 'Complete Know Your Business (KYB) verification flow using Saudi Commercial Registry (Wathiq) integration.',
        'slug', 'kyb-verification',
        'isPublished', true,
        'settings', jsonb_build_object(
            'showProgressSteps', true,
            'theme', 'light',
            'successMessage', 'Your business has been successfully verified!',
            'failureMessage', 'Unfortunately, we could not verify your business registration.',
            'pendingMessage', 'Your verification requires additional review.'
        ),
        'sections', jsonb_build_array(
            -- Section 1: Business Information (User Input)
            jsonb_build_object(
                'id', 'section-business-info',
                'name', 'Business Information',
                'description', 'Enter your Saudi Commercial Registration details',
                'order', 1,
                'sectionType', 'visible',
                'trigger', jsonb_build_object('type', 'initial'),
                'fields', jsonb_build_array(
                    jsonb_build_object(
                        'id', 'field-cr-number',
                        'name', 'crNationalNumber',
                        'label', 'CR National Number',
                        'type', 'text',
                        'required', true,
                        'visible', true,
                        'source', jsonb_build_object('type', 'user_input'),
                        'placeholder', '7013995753',
                        'helpText', '10-digit Saudi Commercial Registration national number',
                        'validation', jsonb_build_object(
                            'pattern', '^[0-9]{10}$',
                            'minLength', 10,
                            'maxLength', 10
                        )
                    )
                ),
                'onComplete', jsonb_build_object(
                    'type', 'run_pipeline',
                    'pipelineId', v_pipeline_id::text
                )
            ),
            -- Section 2: Verification Results (Silent)
            jsonb_build_object(
                'id', 'section-verification-results',
                'name', 'Verification Results',
                'description', 'Business registration verification details',
                'order', 2,
                'sectionType', 'silent',
                'trigger', jsonb_build_object(
                    'type', 'on_workflow_result',
                    'sourceSectionId', 'section-business-info',
                    'workflowResult', 'verified'
                ),
                'fields', jsonb_build_array(
                    jsonb_build_object(
                        'id', 'field-verified-name',
                        'name', 'verifiedBusinessName',
                        'label', 'Verified Business Name',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object(
                            'type', 'workflow_response',
                            'fieldPath', 'wathiq_fullinfo.data.name'
                        )
                    ),
                    jsonb_build_object(
                        'id', 'field-status-name',
                        'name', 'statusName',
                        'label', 'Status',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object(
                            'type', 'workflow_response',
                            'fieldPath', 'wathiq_fullinfo.data.status.name'
                        )
                    ),
                    jsonb_build_object(
                        'id', 'field-capital',
                        'name', 'crCapital',
                        'label', 'Registered Capital',
                        'type', 'number',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object(
                            'type', 'workflow_response',
                            'fieldPath', 'wathiq_fullinfo.data.crCapital'
                        )
                    )
                ),
                'onComplete', jsonb_build_object('type', 'evaluate_rules')
            )
        ),
        'pipelines', jsonb_build_array(
            jsonb_build_object(
                'id', v_pipeline_id::text,
                'name', 'KYB Verification Pipeline',
                'triggerAfterSections', jsonb_build_array('section-business-info'),
                'enrichments', jsonb_build_array(
                    jsonb_build_object(
                        'id', 'enrichment-wathiq-fullinfo',
                        'name', 'Wathiq Full Business Info',
                        'provider', 'mock_wathiq',
                        'checkType', 'fullinfo',
                        'inputMapping', jsonb_build_object('id', 'input.crNationalNumber'),
                        'outputKey', 'wathiq_fullinfo',
                        'parallel', false,
                        'optional', false,
                        'timeout', 30
                    )
                ),
                'onComplete', jsonb_build_object('type', 'evaluate_decision_rules')
            )
        ),
        'decisionRules', jsonb_build_array(
            -- Rule 1: Provider Error / Not Found
            jsonb_build_object(
                'id', 'rule-provider-error',
                'name', 'Provider Error - CR Not Found',
                'priority', 100,
                'conditions', jsonb_build_object(
                    'logic', 'OR',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.status', 'operator', 'equals', 'value', 'error'),
                        jsonb_build_object('field', 'wathiq_fullinfo', 'operator', 'not_exists')
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'deny',
                    'message', 'Business registration not found',
                    'reason', 'CR National Number not found in Saudi Commercial Registry'
                )
            ),
            -- Rule 2: CR Cancelled (status.id = 3)
            jsonb_build_object(
                'id', 'rule-cr-cancelled',
                'name', 'CR Cancelled',
                'priority', 95,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.data.status.id', 'operator', 'equals', 'value', 3)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'deny',
                    'message', 'Business registration cancelled',
                    'reason', 'Commercial Registration has been cancelled'
                )
            ),
            -- Rule 3: CR Expired (status.id = 2)
            jsonb_build_object(
                'id', 'rule-cr-expired',
                'name', 'CR Expired',
                'priority', 90,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.data.status.id', 'operator', 'equals', 'value', 2)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'deny',
                    'message', 'Business registration expired',
                    'reason', 'Commercial Registration has expired'
                )
            ),
            -- Rule 4: CR Under Review (status.id = 4)
            jsonb_build_object(
                'id', 'rule-cr-under-review',
                'name', 'CR Under Review',
                'priority', 85,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.data.status.id', 'operator', 'equals', 'value', 4)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'message', 'Business under review by authorities',
                    'reason', 'Commercial Registration is under review'
                )
            ),
            -- Rule 5: Low Capital
            jsonb_build_object(
                'id', 'rule-low-capital',
                'name', 'Low Capital Review',
                'priority', 80,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.data.status.id', 'operator', 'equals', 'value', 1),
                        jsonb_build_object('field', 'wathiq_fullinfo.data.crCapital', 'operator', 'less_than', 'value', 10000)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'message', 'Capital below minimum threshold',
                    'reason', 'Registered capital below minimum requirement'
                )
            ),
            -- Rule 6: Approve Active CR with sufficient capital
            jsonb_build_object(
                'id', 'rule-approve-active',
                'name', 'Approve Active CR',
                'priority', 50,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.data.status.id', 'operator', 'equals', 'value', 1),
                        jsonb_build_object('field', 'wathiq_fullinfo.data.crCapital', 'operator', 'greater_than_or_equals', 'value', 10000)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'approve',
                    'message', 'Business verified successfully',
                    'reason', 'Commercial Registration is active with sufficient capital'
                )
            ),
            -- Rule 7: Default Review
            jsonb_build_object(
                'id', 'rule-default-review',
                'name', 'Default Review',
                'priority', 1,
                'conditions', jsonb_build_object('logic', 'AND', 'conditions', jsonb_build_array()),
                'action', jsonb_build_object(
                    'type', 'review',
                    'message', 'Manual review required',
                    'reason', 'No automatic decision criteria matched'
                )
            )
        )
    );

    -- Delete existing form flow with same slug
    DELETE FROM tenant_test_tenant_123.form_flows WHERE slug = 'kyb-verification';

    -- Insert the form flow
    INSERT INTO tenant_test_tenant_123.form_flows (id, name, description, slug, definition, is_published, created_at, updated_at)
    VALUES (
        v_form_flow_id,
        v_form_flow_json->>'name',
        v_form_flow_json->>'description',
        v_form_flow_json->>'slug',
        v_form_flow_json,
        true,
        NOW(),
        NOW()
    );

    RAISE NOTICE '';
    RAISE NOTICE '============================================================';
    RAISE NOTICE 'KYB Verification Setup Complete!';
    RAISE NOTICE '============================================================';
    RAISE NOTICE '';
    RAISE NOTICE 'Form Flow ID: %', v_form_flow_id;
    RAISE NOTICE 'Pipeline ID: %', v_pipeline_id;
    RAISE NOTICE 'Slug: kyb-verification';
    RAISE NOTICE '';
    RAISE NOTICE 'Provider: mock_wathiq';
    RAISE NOTICE 'Check Type: fullinfo';
    RAISE NOTICE '';
    RAISE NOTICE 'Decision Rules:';
    RAISE NOTICE '  1. [Priority 100] Provider Error -> DENY';
    RAISE NOTICE '  2. [Priority 95] CR Cancelled -> DENY';
    RAISE NOTICE '  3. [Priority 90] CR Expired -> DENY';
    RAISE NOTICE '  4. [Priority 85] CR Under Review -> REVIEW';
    RAISE NOTICE '  5. [Priority 80] Low Capital -> REVIEW';
    RAISE NOTICE '  6. [Priority 50] Active CR -> APPROVE';
    RAISE NOTICE '  7. [Priority 1] Default -> REVIEW';
    RAISE NOTICE '';
    RAISE NOTICE 'Test CR Numbers:';
    RAISE NOTICE '  - 7013995753: Active business (APPROVE)';
    RAISE NOTICE '  - 0000123456: Not found (DENY)';
    RAISE NOTICE '  - 9999123456: Expired (DENY)';
    RAISE NOTICE '  - 8888123456: Cancelled (DENY)';
    RAISE NOTICE '  - 7777123456: Under review (REVIEW)';
    RAISE NOTICE '';
    RAISE NOTICE 'Access URLs:';
    RAISE NOTICE '  - Public form: http://localhost:3010/api/v1/form-flows/public/kyb-verification/start';
    RAISE NOTICE '  - Dashboard: http://localhost:3000/form-flows';
    RAISE NOTICE '';
    RAISE NOTICE '============================================================';

END $$;

-- Verify setup
SELECT 'Providers in Catalog:' as info;
SELECT code, name, category FROM public.provider_catalog WHERE code = 'mock_wathiq';

SELECT 'Check Types:' as info;
SELECT pc.code as provider, ct.code as check_type, ct.name
FROM public.provider_check_types ct
JOIN public.provider_catalog pc ON ct.provider_id = pc.id
WHERE pc.code = 'mock_wathiq';

SELECT 'Tenant Provider Configs:' as info;
SELECT provider_code, name, status, environment
FROM tenant_test_tenant_123.provider_configs
WHERE provider_code = 'mock_wathiq';

SELECT 'Form Flows:' as info;
SELECT id, name, slug, is_published
FROM tenant_test_tenant_123.form_flows
WHERE slug = 'kyb-verification';
