-- Salis Platform - Test Data Seed Script
-- Run this after the database is initialized

-- First, create the test tenant if it doesn't exist
INSERT INTO public.tenants (id, slug, name, status, plan)
VALUES ('test-tenant-123', 'test-tenant', 'Test Tenant', 'active', 'enterprise')
ON CONFLICT (id) DO NOTHING;

-- Create the tenant schema if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'tenant_test_tenant_123') THEN
        CREATE SCHEMA tenant_test_tenant_123;
    END IF;
END $$;

-- Switch to test tenant schema
SET search_path TO tenant_test_tenant_123, public;

-- Clear existing test data
DELETE FROM verification_checks;
DELETE FROM verifications;
DELETE FROM api_keys;
DELETE FROM decision_rules;
DELETE FROM workflows;

-- Insert default workflow for consumer loans
INSERT INTO workflows (id, name, description, status, is_default, definition, created_at)
VALUES (
    'a0000000-0000-0000-0000-000000000001'::uuid,
    'Consumer Loan Verification',
    'Standard verification flow for consumer loan applications',
    'active',
    true,
    '{
        "steps": [
            {
                "id": "step_credit",
                "name": "Credit Check",
                "providerCode": "equifax",
                "checkType": "credit_report",
                "required": true,
                "timeout": 60
            },
            {
                "id": "step_identity",
                "name": "Identity Verification",
                "providerCode": "equifax",
                "checkType": "identity_check",
                "required": true,
                "timeout": 60
            },
            {
                "id": "step_aml",
                "name": "AML Screening",
                "providerCode": "ofac",
                "checkType": "aml_screening",
                "required": true,
                "timeout": 30
            }
        ],
        "settings": {
            "executeParallel": false,
            "stopOnFirstFailure": false,
            "timeoutSeconds": 300
        }
    }'::jsonb,
    NOW()
);

-- Insert SME KYB workflow
INSERT INTO workflows (id, name, description, status, is_default, definition, created_at)
VALUES (
    'a0000000-0000-0000-0000-000000000002'::uuid,
    'SME KYB Flow',
    'Know Your Business verification for small/medium enterprises',
    'active',
    false,
    '{
        "steps": [
            {
                "id": "step_business_credit",
                "name": "Business Credit Check",
                "providerCode": "experian",
                "checkType": "business_credit",
                "required": true,
                "timeout": 60
            },
            {
                "id": "step_aml",
                "name": "Business AML Screening",
                "providerCode": "ofac",
                "checkType": "aml_screening",
                "required": true,
                "timeout": 30
            },
            {
                "id": "step_doc_verify",
                "name": "Document Verification",
                "providerCode": "veriff",
                "checkType": "document_verification",
                "required": false,
                "timeout": 120
            }
        ],
        "settings": {
            "executeParallel": true,
            "stopOnFirstFailure": false,
            "timeoutSeconds": 300
        }
    }'::jsonb,
    NOW()
);

-- Insert decision rules

-- Rule 1: Approve if credit score >= 700 and no AML matches
INSERT INTO decision_rules (id, name, description, priority, is_active, workflow_id, conditions, action, created_at)
VALUES (
    'b0000000-0000-0000-0000-000000000001'::uuid,
    'Auto-Approve High Credit Score',
    'Automatically approve applicants with excellent credit and no AML issues',
    100,
    true,
    NULL, -- Applies to all workflows
    '{
        "logic": "AND",
        "conditions": [
            {"field": "$.checks.step_credit.data.creditScore", "operator": "greater_than_or_equals", "value": 700},
            {"field": "$.checks.step_aml.data.watchlistMatch", "operator": "equals", "value": false}
        ]
    }'::jsonb,
    '{
        "decision": "approved",
        "reason": "Excellent credit score and clean AML screening"
    }'::jsonb,
    NOW()
);

-- Rule 2: Deny if credit score < 500
INSERT INTO decision_rules (id, name, description, priority, is_active, workflow_id, conditions, action, created_at)
VALUES (
    'b0000000-0000-0000-0000-000000000002'::uuid,
    'Deny Very Low Credit Score',
    'Automatically deny applicants with very poor credit',
    90,
    true,
    NULL,
    '{
        "logic": "AND",
        "conditions": [
            {"field": "$.checks.step_credit.data.creditScore", "operator": "less_than", "value": 500}
        ]
    }'::jsonb,
    '{
        "decision": "denied",
        "reason": "Credit score below minimum threshold"
    }'::jsonb,
    NOW()
);

-- Rule 3: Flag for review if AML match found
INSERT INTO decision_rules (id, name, description, priority, is_active, workflow_id, conditions, action, created_at)
VALUES (
    'b0000000-0000-0000-0000-000000000003'::uuid,
    'Review AML Matches',
    'Flag for manual review if potential AML watchlist match',
    95,
    true,
    NULL,
    '{
        "logic": "AND",
        "conditions": [
            {"field": "$.checks.step_aml.data.watchlistMatch", "operator": "equals", "value": true}
        ]
    }'::jsonb,
    '{
        "decision": "review",
        "reason": "Potential AML watchlist match requires manual review"
    }'::jsonb,
    NOW()
);

-- Rule 4: Approve if credit score between 600-699 with identity verified
INSERT INTO decision_rules (id, name, description, priority, is_active, workflow_id, conditions, action, created_at)
VALUES (
    'b0000000-0000-0000-0000-000000000004'::uuid,
    'Approve Medium Credit with Identity Match',
    'Approve applicants with fair credit if identity is verified',
    80,
    true,
    'a0000000-0000-0000-0000-000000000001'::uuid, -- Only for Consumer Loan workflow
    '{
        "logic": "AND",
        "conditions": [
            {"field": "$.checks.step_credit.data.creditScore", "operator": "greater_than_or_equals", "value": 600},
            {"field": "$.checks.step_credit.data.creditScore", "operator": "less_than", "value": 700},
            {"field": "$.checks.step_identity.data.identityMatch", "operator": "equals", "value": true},
            {"field": "$.checks.step_aml.data.watchlistMatch", "operator": "equals", "value": false}
        ]
    }'::jsonb,
    '{
        "decision": "approved",
        "reason": "Fair credit score with verified identity and clean AML"
    }'::jsonb,
    NOW()
);

-- Rule 5: Review if identity mismatch
INSERT INTO decision_rules (id, name, description, priority, is_active, workflow_id, conditions, action, created_at)
VALUES (
    'b0000000-0000-0000-0000-000000000005'::uuid,
    'Review Identity Mismatch',
    'Flag for review if identity verification failed',
    85,
    true,
    NULL,
    '{
        "logic": "AND",
        "conditions": [
            {"field": "$.checks.step_identity.data.identityMatch", "operator": "equals", "value": false}
        ]
    }'::jsonb,
    '{
        "decision": "review",
        "reason": "Identity verification mismatch requires manual review"
    }'::jsonb,
    NOW()
);

-- Rule 6: Default review for unmatched cases
INSERT INTO decision_rules (id, name, description, priority, is_active, workflow_id, conditions, action, created_at)
VALUES (
    'b0000000-0000-0000-0000-000000000006'::uuid,
    'Default Review',
    'Default to manual review for cases that dont match other rules',
    1,
    true,
    NULL,
    '{
        "logic": "AND",
        "conditions": []
    }'::jsonb,
    '{
        "decision": "review",
        "reason": "Does not match automatic decision criteria - requires manual review"
    }'::jsonb,
    NOW()
);

-- Insert a test API key (hash of "sk_test_abc123def456ghi789")
INSERT INTO api_keys (id, name, key_hash, key_prefix, environment, created_at)
VALUES (
    'c0000000-0000-0000-0000-000000000001'::uuid,
    'Development Test Key',
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', -- SHA256 placeholder
    'sk_test_abc1',
    'sandbox',
    NOW()
);

-- Verify the data
SELECT 'Workflows:' as table_name, COUNT(*) as count FROM workflows
UNION ALL
SELECT 'Decision Rules:', COUNT(*) FROM decision_rules
UNION ALL
SELECT 'API Keys:', COUNT(*) FROM api_keys;

-- Show the workflows
SELECT id, name, is_default, status FROM workflows;

-- Show the rules
SELECT id, name, priority, (action->>'decision') as decision FROM decision_rules ORDER BY priority DESC;
