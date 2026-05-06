-- ============================================================================
-- Production-Ready KYB Verification Form Flow
-- ============================================================================
--
-- This creates a WORKING KYB form flow using the mock_wathiq provider.
-- The form flow uses the actual database schema structure.
--
-- Prerequisites:
--   - mock_wathiq provider must exist in provider_catalog
--   - mock-providers service must be running on localhost:3020
--
-- Test CR Numbers:
--   - 7013995753: Active business (APPROVE)
--   - 0000123456: Not found (DENY)
--   - 9999123456: Expired (DENY)
--   - 8888123456: Cancelled (DENY)
--   - 7777123456: Under review (REVIEW)
-- ============================================================================

-- Use the first test tenant
DO $$
DECLARE
    v_tenant_schema TEXT := 'tenant_00000000_0000_0000_0000_000000000001';
    v_form_flow_id UUID := gen_random_uuid();
    v_pipeline_id UUID := gen_random_uuid();
    v_config JSONB;
BEGIN
    -- Build the form flow configuration
    v_config := jsonb_build_object(
        'sections', jsonb_build_array(
            -- Section 1: Business Information (User Input)
            jsonb_build_object(
                'id', 'section-business-info',
                'name', 'Business Information',
                'description', 'Enter your Saudi Commercial Registration details to verify your business.',
                'order', 0,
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
                        'helpText', '10-digit Saudi Commercial Registration number. Test: 7013995753 (Active), 0000123456 (Not Found), 9999123456 (Expired)',
                        'validation', jsonb_build_object(
                            'pattern', '^[0-9]{10}$',
                            'minLength', 10,
                            'maxLength', 10
                        )
                    ),
                    jsonb_build_object(
                        'id', 'field-contact-email',
                        'name', 'contactEmail',
                        'label', 'Contact Email',
                        'type', 'email',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'user_input'),
                        'placeholder', 'contact@company.sa',
                        'helpText', 'Business contact email for verification notifications'
                    )
                ),
                'onComplete', jsonb_build_object(
                    'type', 'run_pipeline',
                    'pipelineId', v_pipeline_id::text
                ),
                'branches', jsonb_build_object(
                    'onVerified', jsonb_build_object('type', 'success'),
                    'onDenied', jsonb_build_object('type', 'failure'),
                    'onReview', jsonb_build_object('type', 'pending'),
                    'onError', jsonb_build_object('type', 'failure')
                )
            ),
            -- Section 2: Verification Results (Silent - Auto-populated)
            jsonb_build_object(
                'id', 'section-verification-results',
                'name', 'Verification Results',
                'description', 'Business registration details from Wathiq API',
                'order', 1,
                'sectionType', 'silent',
                'trigger', jsonb_build_object(
                    'type', 'on_workflow_result',
                    'sourceSectionId', 'section-business-info',
                    'workflowResult', 'verified'
                ),
                'fields', jsonb_build_array(
                    -- Business Name from Wathiq
                    jsonb_build_object(
                        'id', 'field-business-name',
                        'name', 'verifiedBusinessName',
                        'label', 'Business Name',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object(
                            'type', 'workflow_response',
                            'fieldPath', 'wathiq_fullinfo.data.name'
                        )
                    ),
                    -- Status Name
                    jsonb_build_object(
                        'id', 'field-status',
                        'name', 'businessStatus',
                        'label', 'Registration Status',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object(
                            'type', 'workflow_response',
                            'fieldPath', 'wathiq_fullinfo.data.status.name'
                        )
                    ),
                    -- Capital
                    jsonb_build_object(
                        'id', 'field-capital',
                        'name', 'registeredCapital',
                        'label', 'Registered Capital (SAR)',
                        'type', 'number',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object(
                            'type', 'workflow_response',
                            'fieldPath', 'wathiq_fullinfo.data.crCapital'
                        )
                    ),
                    -- City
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
                    ),
                    -- Entity Type
                    jsonb_build_object(
                        'id', 'field-entity-type',
                        'name', 'entityType',
                        'label', 'Entity Type',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object(
                            'type', 'workflow_response',
                            'fieldPath', 'wathiq_fullinfo.data.entityType.formName'
                        )
                    ),
                    -- Issue Date
                    jsonb_build_object(
                        'id', 'field-issue-date',
                        'name', 'issueDate',
                        'label', 'Registration Date',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object(
                            'type', 'workflow_response',
                            'fieldPath', 'wathiq_fullinfo.data.issueDateGregorian'
                        )
                    )
                ),
                'onComplete', jsonb_build_object('type', 'evaluate_rules'),
                'branches', jsonb_build_object(
                    'onVerified', jsonb_build_object('type', 'success'),
                    'onDenied', jsonb_build_object('type', 'failure'),
                    'onReview', jsonb_build_object('type', 'pending'),
                    'onError', jsonb_build_object('type', 'failure')
                )
            )
        ),
        -- Pipeline: Wathiq Business Verification
        'pipelines', jsonb_build_array(
            jsonb_build_object(
                'id', v_pipeline_id::text,
                'name', 'Wathiq Business Verification',
                'triggerAfterSections', jsonb_build_array('section-business-info'),
                'enrichments', jsonb_build_array(
                    jsonb_build_object(
                        'id', 'enrichment-wathiq',
                        'name', 'Wathiq CR Full Details',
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
        -- Decision Rules based on REAL Wathiq API response structure
        'decisionRules', jsonb_build_array(
            -- Rule 1: Provider Error (highest priority)
            jsonb_build_object(
                'id', 'rule-error',
                'name', 'Provider Error',
                'priority', 1,
                'conditions', jsonb_build_object(
                    'logic', 'OR',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.status', 'operator', 'equals', 'value', 'error'),
                        jsonb_build_object('field', 'wathiq_fullinfo', 'operator', 'not_exists')
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'deny',
                    'reason', 'CR National Number not found or provider error'
                )
            ),
            -- Rule 2: CR Cancelled (status.id = 3)
            jsonb_build_object(
                'id', 'rule-cancelled',
                'name', 'CR Cancelled',
                'priority', 2,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.data.status.id', 'operator', 'equals', 'value', 3)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'deny',
                    'reason', 'Commercial Registration has been cancelled'
                )
            ),
            -- Rule 3: CR Expired (status.id = 2)
            jsonb_build_object(
                'id', 'rule-expired',
                'name', 'CR Expired',
                'priority', 3,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.data.status.id', 'operator', 'equals', 'value', 2)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'deny',
                    'reason', 'Commercial Registration has expired'
                )
            ),
            -- Rule 4: CR Under Review (status.id = 4)
            jsonb_build_object(
                'id', 'rule-under-review',
                'name', 'CR Under Review',
                'priority', 4,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.data.status.id', 'operator', 'equals', 'value', 4)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'reason', 'Commercial Registration is under review by authorities'
                )
            ),
            -- Rule 5: In Liquidation
            jsonb_build_object(
                'id', 'rule-liquidation',
                'name', 'In Liquidation',
                'priority', 5,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.data.inLiquidationProcess', 'operator', 'equals', 'value', true)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'reason', 'Company is in liquidation process'
                )
            ),
            -- Rule 6: Low Capital (active but capital < 10000)
            jsonb_build_object(
                'id', 'rule-low-capital',
                'name', 'Low Capital',
                'priority', 6,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'wathiq_fullinfo.data.status.id', 'operator', 'equals', 'value', 1),
                        jsonb_build_object('field', 'wathiq_fullinfo.data.crCapital', 'operator', 'less_than', 'value', 10000)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'reason', 'Registered capital below minimum threshold (10,000 SAR)'
                )
            ),
            -- Rule 7: Approve Active CR (status.id = 1, capital >= 10000)
            jsonb_build_object(
                'id', 'rule-approve',
                'name', 'Approve Active CR',
                'priority', 7,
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
                    'reason', 'Commercial Registration verified: Active status with sufficient capital'
                )
            ),
            -- Rule 8: Default Review (catch-all)
            jsonb_build_object(
                'id', 'rule-default',
                'name', 'Default Review',
                'priority', 99,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array()
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'reason', 'Manual review required - no automatic decision criteria matched'
                )
            )
        ),
        -- Settings
        'settings', jsonb_build_object(
            'showProgressSteps', true,
            'successMessage', 'Your business has been successfully verified! You may proceed with your application.',
            'failureMessage', 'We could not verify your business registration. Please check the CR number and try again, or contact support.',
            'pendingMessage', 'Your verification requires additional review. Our team will contact you within 1-2 business days.'
        )
    );

    -- Delete existing form flow with same slug
    EXECUTE format(
        'DELETE FROM %I.form_flows WHERE slug = $1',
        v_tenant_schema
    ) USING 'production-kyb-verification';

    -- Insert the new form flow
    EXECUTE format(
        'INSERT INTO %I.form_flows (id, name, slug, description, status, config, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())',
        v_tenant_schema
    ) USING
        v_form_flow_id,
        'Production KYB Verification',
        'production-kyb-verification',
        'Production-ready KYB verification using Mock Wathiq API. Tests: 7013995753 (Active/Approve), 0000123456 (Not Found/Deny), 9999123456 (Expired/Deny), 8888123456 (Cancelled/Deny), 7777123456 (Under Review/Review)',
        'published',
        v_config;

    RAISE NOTICE '';
    RAISE NOTICE '============================================================';
    RAISE NOTICE 'Production KYB Verification Form Flow Created!';
    RAISE NOTICE '============================================================';
    RAISE NOTICE '';
    RAISE NOTICE 'Form Flow ID: %', v_form_flow_id;
    RAISE NOTICE 'Pipeline ID: %', v_pipeline_id;
    RAISE NOTICE 'Slug: production-kyb-verification';
    RAISE NOTICE 'Status: published';
    RAISE NOTICE '';
    RAISE NOTICE 'Provider: mock_wathiq';
    RAISE NOTICE 'Check Type: fullinfo';
    RAISE NOTICE '';
    RAISE NOTICE 'Decision Rules (by priority):';
    RAISE NOTICE '  1. Provider Error -> DENY';
    RAISE NOTICE '  2. CR Cancelled (status.id=3) -> DENY';
    RAISE NOTICE '  3. CR Expired (status.id=2) -> DENY';
    RAISE NOTICE '  4. CR Under Review (status.id=4) -> REVIEW';
    RAISE NOTICE '  5. In Liquidation -> REVIEW';
    RAISE NOTICE '  6. Low Capital (<10000) -> REVIEW';
    RAISE NOTICE '  7. Active CR (status.id=1, capital>=10000) -> APPROVE';
    RAISE NOTICE '  99. Default -> REVIEW';
    RAISE NOTICE '';
    RAISE NOTICE 'Test CR Numbers:';
    RAISE NOTICE '  - 7013995753: Active, capital=25000 -> APPROVE';
    RAISE NOTICE '  - 0000123456: Not found -> DENY';
    RAISE NOTICE '  - 9999123456: Expired -> DENY';
    RAISE NOTICE '  - 8888123456: Cancelled -> DENY';
    RAISE NOTICE '  - 7777123456: Under Review -> REVIEW';
    RAISE NOTICE '';
    RAISE NOTICE 'API Endpoints:';
    RAISE NOTICE '  Start: POST /api/v1/form-flows/public/production-kyb-verification/start';
    RAISE NOTICE '  Submit: POST /api/v1/form-flows/submissions/:id/sections/:sectionId';
    RAISE NOTICE '';
    RAISE NOTICE '============================================================';

END $$;

-- Verify the form flow was created
SELECT
    id,
    name,
    slug,
    status,
    description,
    created_at
FROM tenant_00000000_0000_0000_0000_000000000001.form_flows
WHERE slug = 'production-kyb-verification';

-- Show the pipeline configuration
SELECT
    name,
    jsonb_pretty(config->'pipelines'->0) as pipeline
FROM tenant_00000000_0000_0000_0000_000000000001.form_flows
WHERE slug = 'production-kyb-verification';

-- Show the decision rules
SELECT
    name,
    jsonb_array_length(config->'decisionRules') as rule_count
FROM tenant_00000000_0000_0000_0000_000000000001.form_flows
WHERE slug = 'production-kyb-verification';
