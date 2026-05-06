-- ============================================================================
-- Production KYB Verification Form Flow
-- ============================================================================
--
-- This script creates a complete KYB (Know Your Business) verification form flow
-- that uses REAL provider integrations with proper decision rules.
--
-- Provider: mock_wathiq (Mock Saudi Commercial Registry)
-- - Connects to local mock server at localhost:3020
-- - Response structure matches REAL Wathiq API
--
-- Prerequisites:
-- 1. Run seed-mock-wathiq.sql first to create the provider
-- 2. Tenant schema must exist
--
-- Test CR Number patterns:
-- - 7013995753: Active business (approve)
-- - 0000123456: Not found (deny)
-- - 9999123456: Expired (deny)
-- - 8888123456: Cancelled (deny)
-- - 7777123456: Under review (review)
-- ============================================================================

-- Set the tenant ID (change this for different tenants)
\set tenant_id 'test-tenant-123'
\set tenant_schema 'tenant_test_tenant_123'

-- Generate UUIDs for form flow components
DO $$
DECLARE
    v_form_flow_id UUID := gen_random_uuid();
    v_pipeline_id UUID := gen_random_uuid();
    v_tenant_id TEXT := 'test-tenant-123';
    v_tenant_schema TEXT := 'tenant_test_tenant_123';
    v_form_flow_json JSONB;
BEGIN
    -- Build the complete form flow JSON
    v_form_flow_json := jsonb_build_object(
        'id', v_form_flow_id::text,
        'tenantId', v_tenant_id,
        'name', 'KYB Business Verification',
        'description', 'Complete Know Your Business (KYB) verification flow using Saudi Commercial Registry (Wathiq) integration.',
        'slug', 'kyb-verification',
        'isPublished', true,
        'settings', jsonb_build_object(
            'showProgressSteps', true,
            'theme', 'light',
            'successMessage', 'Your business has been successfully verified! You may proceed with the application.',
            'failureMessage', 'Unfortunately, we could not verify your business registration. Please contact support for assistance.',
            'pendingMessage', 'Your verification requires additional review. Our team will contact you within 1-2 business days.'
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
                    ),
                    jsonb_build_object(
                        'id', 'field-business-name',
                        'name', 'expectedBusinessName',
                        'label', 'Expected Business Name (Optional)',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'user_input'),
                        'placeholder', 'Company name for verification',
                        'helpText', 'Optional: Enter the expected business name for additional verification'
                    )
                ),
                'onComplete', jsonb_build_object(
                    'type', 'run_pipeline',
                    'pipelineId', v_pipeline_id::text
                )
            ),
            -- Section 2: Verification Results (Silent - Auto-filled)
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
                        'id', 'field-status-id',
                        'name', 'statusId',
                        'label', 'Status ID',
                        'type', 'number',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object(
                            'type', 'workflow_response',
                            'fieldPath', 'wathiq_fullinfo.data.status.id'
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
                    ),
                    jsonb_build_object(
                        'id', 'field-city',
                        'name', 'headquarterCity',
                        'label', 'Headquarters City',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object(
                            'type', 'workflow_response',
                            'fieldPath', 'wathiq_fullinfo.data.headquarterCityName'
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
                        'inputMapping', jsonb_build_object(
                            'id', 'input.crNationalNumber'
                        ),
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
            -- Rule 1: Provider Error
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
                    'reason', 'The provided CR National Number was not found in the Saudi Commercial Registry'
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
                    'message', 'Business registration has been cancelled',
                    'reason', 'The Commercial Registration has been cancelled and is no longer valid'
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
                    'message', 'Business registration has expired',
                    'reason', 'The Commercial Registration has expired. Please renew before proceeding.'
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
                    'message', 'Business registration is under review',
                    'reason', 'The Commercial Registration is currently under review by the authorities'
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
                    'message', 'Business capital below minimum threshold',
                    'reason', 'The registered capital is below the minimum requirement'
                )
            ),
            -- Rule 6: In Liquidation
            jsonb_build_object(
                'id', 'rule-in-liquidation',
                'name', 'Company In Liquidation',
                'priority', 75,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.data.inLiquidationProcess', 'operator', 'equals', 'value', true)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'message', 'Company is in liquidation process',
                    'reason', 'The company is currently undergoing liquidation'
                )
            ),
            -- Rule 7: Approve Active CR
            jsonb_build_object(
                'id', 'rule-approve-active',
                'name', 'Approve Active CR',
                'priority', 50,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.data.status.id', 'operator', 'equals', 'value', 1),
                        jsonb_build_object('field', 'wathiq_fullinfo.data.crCapital', 'operator', 'greater_than_or_equals', 'value', 10000),
                        jsonb_build_object('field', 'wathiq_fullinfo.data.inLiquidationProcess', 'operator', 'equals', 'value', false)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'approve',
                    'message', 'Business registration verified successfully',
                    'reason', 'Commercial Registration is active with valid status and sufficient capital'
                )
            ),
            -- Rule 8: Default Review
            jsonb_build_object(
                'id', 'rule-default-review',
                'name', 'Default Review',
                'priority', 1,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array()
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'message', 'Manual review required',
                    'reason', 'Verification did not match any automatic decision criteria'
                )
            )
        )
    );

    -- Delete existing form flow with same slug (for idempotent re-runs)
    EXECUTE format(
        'DELETE FROM %I.form_flows WHERE slug = $1',
        v_tenant_schema
    ) USING 'kyb-verification';

    -- Insert the form flow
    EXECUTE format(
        'INSERT INTO %I.form_flows (id, name, description, slug, definition, is_published, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())',
        v_tenant_schema
    ) USING
        v_form_flow_id,
        v_form_flow_json->>'name',
        v_form_flow_json->>'description',
        v_form_flow_json->>'slug',
        v_form_flow_json,
        true;

    RAISE NOTICE '============================================================';
    RAISE NOTICE 'KYB Business Verification Form Flow Created Successfully!';
    RAISE NOTICE '============================================================';
    RAISE NOTICE 'Form Flow ID: %', v_form_flow_id;
    RAISE NOTICE 'Pipeline ID: %', v_pipeline_id;
    RAISE NOTICE 'Tenant: %', v_tenant_id;
    RAISE NOTICE 'Slug: kyb-verification';
    RAISE NOTICE '';
    RAISE NOTICE 'Provider: mock_wathiq';
    RAISE NOTICE 'Check Type: fullinfo';
    RAISE NOTICE '';
    RAISE NOTICE 'Test CR Number patterns:';
    RAISE NOTICE '  - 7013995753: Active business (APPROVE)';
    RAISE NOTICE '  - 0000123456: Not found (DENY)';
    RAISE NOTICE '  - 9999123456: Expired (DENY)';
    RAISE NOTICE '  - 8888123456: Cancelled (DENY)';
    RAISE NOTICE '  - 7777123456: Under review (REVIEW)';
    RAISE NOTICE '';
    RAISE NOTICE 'Access form via: /form-flows/public/kyb-verification';
    RAISE NOTICE '============================================================';

END $$;

-- Verify the form flow was created
SELECT
    id,
    name,
    slug,
    is_published,
    created_at
FROM tenant_test_tenant_123.form_flows
WHERE slug = 'kyb-verification';
