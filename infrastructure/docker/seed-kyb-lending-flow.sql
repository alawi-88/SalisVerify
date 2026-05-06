-- ============================================================================
-- KYB Lending Verification Form Flow
-- ============================================================================
--
-- Comprehensive KYB lending verification with deep pipeline chaining.
-- Only 2 inputs (CR Number + National ID) cascade through 4 providers,
-- 7 enrichments across 3 pipelines, and 13 decision rules.
--
-- Prerequisites:
--   1. Tenant schema must exist (run seed-demo.sh first)
--   2. Saudi providers must exist in provider_catalog:
--      - seed-saudi-cr.sql
--      - seed-saudi-credit.sql
--      - seed-saudi-phone.sql
--      - seed-saudi-screening.sql
--   3. Mock providers server running at localhost:3020
--
-- Enrichment Chain:
--   USER: crNumber + authorizedPersonNationalId
--     → Pipeline 1 (sequential): CR verify + UBOs
--       → Pipeline 2 (parallel): Screening + Credit + Phone ← CHAINED
--         → Pipeline 3 (sequential): Owner screening + Owner credit ← CHAINED
--           → 13 Decision Rules → APPROVE / DENY / REVIEW
--
-- 12 Test Paths:
--   CR 7010000001 + NID 1000000001 → APPROVE (happy path)
--   CR 9999000002 + NID 1000000002 → DENY   (CR expired)
--   CR 8888000003 + NID 1000000003 → DENY   (CR cancelled)
--   CR 7010000004 + NID 1000000004 → REVIEW (low capital)
--   CR 7010000005 + NID 1000000005 → DENY   (credit: 420, 2 defaults)
--   CR 7010000006 + NID 1000000006 → DENY   (sanctions: OFAC)
--   CR 7010000007 + NID 1000000007 → REVIEW (PEP: deputy minister)
--   CR 7010000008 + NID 1000000008 → REVIEW (adverse media)
--   CR 7010000009 + NID 1000000009 → REVIEW (phone mismatch)
--   CR 7010000010 + NID 1000000010 → DENY   (multiple issues)
--   CR 0000000011 + NID 1000000011 → DENY   (CR not found)
--   CR 7010000012 + NID 1000000012 → APPROVE (premium)
-- ============================================================================

DO $$
DECLARE
    v_tenant_id TEXT := '00000000-0000-0000-0000-000000000001';
    v_tenant_schema TEXT := 'tenant_00000000_0000_0000_0000_000000000001';
    v_form_flow_id UUID := gen_random_uuid();
    v_pipeline_1_id UUID := gen_random_uuid();
    v_pipeline_2_id UUID := gen_random_uuid();
    v_pipeline_3_id UUID := gen_random_uuid();
    v_config JSONB;
BEGIN

    -- ========================================================================
    -- Build the complete form flow config
    -- ========================================================================
    v_config := jsonb_build_object(

        -- ====================================================================
        -- SECTIONS (3)
        -- ====================================================================
        'sections', jsonb_build_array(

            -- Section 1: Business & Applicant Information (Visible — User Input)
            jsonb_build_object(
                'id', 'section-business-info',
                'name', 'Business & Applicant Information',
                'description', 'Enter the Commercial Registration number and the authorized person''s National ID to begin the KYB lending verification.',
                'order', 0,
                'sectionType', 'visible',
                'trigger', jsonb_build_object('type', 'initial'),
                'fields', jsonb_build_array(
                    jsonb_build_object(
                        'id', 'field-cr-number',
                        'name', 'crNumber',
                        'label', 'Commercial Registration Number',
                        'type', 'text',
                        'required', true,
                        'visible', true,
                        'source', jsonb_build_object('type', 'user_input'),
                        'placeholder', '7010000001',
                        'helpText', '10-digit Saudi Commercial Registration number',
                        'validation', jsonb_build_object(
                            'pattern', '^[0-9]{10}$',
                            'minLength', 10,
                            'maxLength', 10
                        )
                    ),
                    jsonb_build_object(
                        'id', 'field-national-id',
                        'name', 'authorizedPersonNationalId',
                        'label', 'Authorized Person National ID',
                        'type', 'text',
                        'required', true,
                        'visible', true,
                        'source', jsonb_build_object('type', 'user_input'),
                        'placeholder', '1000000001',
                        'helpText', '10-digit Saudi National ID starting with 1',
                        'validation', jsonb_build_object(
                            'pattern', '^1[0-9]{9}$',
                            'minLength', 10,
                            'maxLength', 10
                        )
                    )
                ),
                'onComplete', jsonb_build_object(
                    'type', 'run_pipeline',
                    'pipelineId', v_pipeline_1_id::text
                ),
                'branches', jsonb_build_object(
                    'onVerified', jsonb_build_object('type', 'success'),
                    'onDenied', jsonb_build_object('type', 'failure'),
                    'onReview', jsonb_build_object('type', 'pending'),
                    'onError', jsonb_build_object('type', 'failure')
                )
            ),

            -- Section 2: Verification Results (Silent — Auto-populated)
            jsonb_build_object(
                'id', 'section-verification-results',
                'name', 'Verification Results',
                'description', 'Automated verification results from all provider checks',
                'order', 1,
                'sectionType', 'silent',
                'trigger', jsonb_build_object(
                    'type', 'on_workflow_result',
                    'sourceSectionId', 'section-business-info',
                    'workflowResult', 'verified'
                ),
                'fields', jsonb_build_array(
                    -- CR Verification fields
                    jsonb_build_object(
                        'id', 'field-company-name',
                        'name', 'companyNameEn',
                        'label', 'Company Name',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'workflow_response', 'fieldPath', 'cr_verification.data.companyNameEn')
                    ),
                    jsonb_build_object(
                        'id', 'field-cr-status',
                        'name', 'crStatus',
                        'label', 'CR Status',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'workflow_response', 'fieldPath', 'cr_verification.data.status')
                    ),
                    jsonb_build_object(
                        'id', 'field-capital',
                        'name', 'capitalSAR',
                        'label', 'Registered Capital (SAR)',
                        'type', 'number',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'workflow_response', 'fieldPath', 'cr_verification.data.capitalSAR')
                    ),
                    jsonb_build_object(
                        'id', 'field-contact-phone',
                        'name', 'contactPhone',
                        'label', 'Contact Phone',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'workflow_response', 'fieldPath', 'cr_verification.data.contactPhone')
                    ),
                    -- Credit fields (authorized person)
                    jsonb_build_object(
                        'id', 'field-credit-score',
                        'name', 'creditScore',
                        'label', 'Credit Score (Authorized)',
                        'type', 'number',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'workflow_response', 'fieldPath', 'credit_authorized.data.creditScore')
                    ),
                    jsonb_build_object(
                        'id', 'field-risk-grade',
                        'name', 'riskGrade',
                        'label', 'Risk Grade',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'workflow_response', 'fieldPath', 'credit_authorized.data.riskGrade')
                    ),
                    -- Screening fields
                    jsonb_build_object(
                        'id', 'field-sanctions-hit',
                        'name', 'sanctionsHit',
                        'label', 'Sanctions Hit',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'workflow_response', 'fieldPath', 'screening_authorized.data.sanctions.hit')
                    ),
                    jsonb_build_object(
                        'id', 'field-pep-hit',
                        'name', 'pepHit',
                        'label', 'PEP Hit',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'workflow_response', 'fieldPath', 'screening_authorized.data.pep.hit')
                    ),
                    -- Phone verification
                    jsonb_build_object(
                        'id', 'field-phone-valid',
                        'name', 'phoneValid',
                        'label', 'Phone Valid',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'workflow_response', 'fieldPath', 'phone_verification.data.valid')
                    ),
                    jsonb_build_object(
                        'id', 'field-phone-matches',
                        'name', 'phoneMatchesNationalId',
                        'label', 'Phone Matches National ID',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'workflow_response', 'fieldPath', 'phone_verification.data.matchesNationalId')
                    ),
                    -- Owner fields
                    jsonb_build_object(
                        'id', 'field-owner-name',
                        'name', 'ownerNameEn',
                        'label', 'Majority Owner Name',
                        'type', 'text',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'workflow_response', 'fieldPath', 'cr_ubos.data.ubos[0].nameEn')
                    ),
                    jsonb_build_object(
                        'id', 'field-owner-credit-score',
                        'name', 'ownerCreditScore',
                        'label', 'Owner Credit Score',
                        'type', 'number',
                        'required', false,
                        'visible', true,
                        'source', jsonb_build_object('type', 'workflow_response', 'fieldPath', 'credit_owner.data.creditScore')
                    )
                ),
                'onComplete', jsonb_build_object('type', 'evaluate_rules'),
                'branches', jsonb_build_object(
                    'onVerified', jsonb_build_object('type', 'success'),
                    'onDenied', jsonb_build_object('type', 'failure'),
                    'onReview', jsonb_build_object('type', 'pending'),
                    'onError', jsonb_build_object('type', 'failure')
                )
            ),

            -- Section 3: Decision (Silent)
            jsonb_build_object(
                'id', 'section-decision',
                'name', 'Decision',
                'description', 'Final lending decision based on all verification checks',
                'order', 2,
                'sectionType', 'silent',
                'trigger', jsonb_build_object('type', 'on_rule_action'),
                'fields', jsonb_build_array()
            )
        ),

        -- ====================================================================
        -- PIPELINES (3)
        -- ====================================================================
        'pipelines', jsonb_build_array(

            -- Pipeline 1: Entity Verification (Sequential)
            -- E1: saudi_cr/verify → cr_verification
            -- E2: saudi_cr/ubos   → cr_ubos
            jsonb_build_object(
                'id', v_pipeline_1_id::text,
                'name', 'Entity Verification',
                'triggerAfterSections', jsonb_build_array('section-business-info'),
                'enrichments', jsonb_build_array(
                    -- E1: CR Verification
                    jsonb_build_object(
                        'id', 'enrichment-cr-verify',
                        'name', 'CR Verification',
                        'provider', 'saudi_cr',
                        'checkType', 'verify',
                        'inputMapping', jsonb_build_object(
                            'crNumber', 'input.crNumber'
                        ),
                        'outputKey', 'cr_verification',
                        'parallel', false,
                        'optional', false,
                        'timeout', 30
                    ),
                    -- E2: UBO Lookup
                    jsonb_build_object(
                        'id', 'enrichment-cr-ubos',
                        'name', 'UBO Lookup',
                        'provider', 'saudi_cr',
                        'checkType', 'ubos',
                        'inputMapping', jsonb_build_object(
                            'crNumber', 'input.crNumber'
                        ),
                        'outputKey', 'cr_ubos',
                        'parallel', false,
                        'optional', false,
                        'timeout', 30
                    )
                ),
                'onComplete', jsonb_build_object(
                    'type', 'run_pipeline',
                    'pipelineId', v_pipeline_2_id::text
                )
            ),

            -- Pipeline 2: Person Verification (Parallel)
            -- E3: saudi_screening/check → screening_authorized  ← fullName CHAINED
            -- E4: saudi_credit/report   → credit_authorized
            -- E5: saudi_phone/verify    → phone_verification    ← phone CHAINED
            jsonb_build_object(
                'id', v_pipeline_2_id::text,
                'name', 'Person Verification',
                'triggerAfterSections', jsonb_build_array('section-business-info'),
                'enrichments', jsonb_build_array(
                    -- E3: Screening — Authorized Person
                    jsonb_build_object(
                        'id', 'enrichment-screening-authorized',
                        'name', 'Screening (Authorized Person)',
                        'provider', 'saudi_screening',
                        'checkType', 'check',
                        'inputMapping', jsonb_build_object(
                            'nationalId', 'input.authorizedPersonNationalId',
                            'fullName', 'cr_ubos.data.ubos[0].nameEn'
                        ),
                        'outputKey', 'screening_authorized',
                        'parallel', true,
                        'optional', false,
                        'timeout', 30
                    ),
                    -- E4: Credit — Authorized Person
                    jsonb_build_object(
                        'id', 'enrichment-credit-authorized',
                        'name', 'Credit Report (Authorized Person)',
                        'provider', 'saudi_credit',
                        'checkType', 'report',
                        'inputMapping', jsonb_build_object(
                            'nationalId', 'input.authorizedPersonNationalId'
                        ),
                        'outputKey', 'credit_authorized',
                        'parallel', true,
                        'optional', false,
                        'timeout', 30
                    ),
                    -- E5: Phone Verification (phone FROM CR contact info)
                    jsonb_build_object(
                        'id', 'enrichment-phone-verify',
                        'name', 'Phone Verification',
                        'provider', 'saudi_phone',
                        'checkType', 'verify',
                        'inputMapping', jsonb_build_object(
                            'phone', 'cr_verification.data.contactPhone',
                            'nationalId', 'input.authorizedPersonNationalId'
                        ),
                        'outputKey', 'phone_verification',
                        'parallel', true,
                        'optional', false,
                        'timeout', 30
                    )
                ),
                'onComplete', jsonb_build_object(
                    'type', 'run_pipeline',
                    'pipelineId', v_pipeline_3_id::text
                )
            ),

            -- Pipeline 3: Owner Deep Check (Sequential)
            -- E6: saudi_screening/check → screening_owner  ← nationalId + fullName CHAINED
            -- E7: saudi_credit/report   → credit_owner     ← nationalId CHAINED
            jsonb_build_object(
                'id', v_pipeline_3_id::text,
                'name', 'Owner Deep Check',
                'triggerAfterSections', jsonb_build_array('section-business-info'),
                'enrichments', jsonb_build_array(
                    -- E6: Screening — Majority Owner
                    jsonb_build_object(
                        'id', 'enrichment-screening-owner',
                        'name', 'Screening (Majority Owner)',
                        'provider', 'saudi_screening',
                        'checkType', 'check',
                        'inputMapping', jsonb_build_object(
                            'nationalId', 'cr_ubos.data.ubos[0].nationalId',
                            'fullName', 'cr_ubos.data.ubos[0].nameEn'
                        ),
                        'outputKey', 'screening_owner',
                        'parallel', false,
                        'optional', true,
                        'timeout', 30
                    ),
                    -- E7: Credit — Majority Owner
                    jsonb_build_object(
                        'id', 'enrichment-credit-owner',
                        'name', 'Credit Report (Majority Owner)',
                        'provider', 'saudi_credit',
                        'checkType', 'report',
                        'inputMapping', jsonb_build_object(
                            'nationalId', 'cr_ubos.data.ubos[0].nationalId'
                        ),
                        'outputKey', 'credit_owner',
                        'parallel', false,
                        'optional', true,
                        'timeout', 30
                    )
                ),
                'onComplete', jsonb_build_object(
                    'type', 'evaluate_decision_rules'
                )
            )
        ),

        -- ====================================================================
        -- DECISION RULES (13)
        -- ====================================================================
        'decisionRules', jsonb_build_array(

            -- ── DENY RULES (Priority 1-19) ──────────────────────────────

            -- P1: CR Not Found / Error
            jsonb_build_object(
                'id', 'rule-cr-error',
                'name', 'CR Not Found or Error',
                'priority', 1,
                'conditions', jsonb_build_object(
                    'logic', 'OR',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'cr_verification.status', 'operator', 'equals', 'value', 'error'),
                        jsonb_build_object('field', 'cr_verification', 'operator', 'not_exists'),
                        jsonb_build_object('field', 'cr_verification', 'operator', 'is_error')
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'deny',
                    'message', 'Business registration not found',
                    'reason', 'The provided CR Number was not found in the Saudi Commercial Registry or the provider returned an error.'
                )
            ),

            -- P5: CR Invalid Status (expired or cancelled)
            jsonb_build_object(
                'id', 'rule-cr-status',
                'name', 'CR Invalid Status',
                'priority', 5,
                'conditions', jsonb_build_object(
                    'logic', 'OR',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'cr_verification.data.status', 'operator', 'equals', 'value', 'expired'),
                        jsonb_build_object('field', 'cr_verification.data.status', 'operator', 'equals', 'value', 'cancelled')
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'deny',
                    'message', 'Business registration is not active',
                    'reason', 'The Commercial Registration status is expired or cancelled. Only active registrations qualify for lending.'
                )
            ),

            -- P10: Sanctions Hit — Authorized Person
            jsonb_build_object(
                'id', 'rule-sanctions-authorized',
                'name', 'Sanctions Hit (Authorized Person)',
                'priority', 10,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'screening_authorized.data.sanctions.hit', 'operator', 'equals', 'value', true)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'deny',
                    'message', 'Sanctions screening failed for authorized person',
                    'reason', 'The authorized person appeared on one or more sanctions lists. Application cannot proceed.'
                )
            ),

            -- P12: Sanctions Hit — Owner
            jsonb_build_object(
                'id', 'rule-sanctions-owner',
                'name', 'Sanctions Hit (Majority Owner)',
                'priority', 12,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'screening_owner.data.sanctions.hit', 'operator', 'equals', 'value', true)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'deny',
                    'message', 'Sanctions screening failed for majority owner',
                    'reason', 'The majority beneficial owner appeared on one or more sanctions lists. Application cannot proceed.'
                )
            ),

            -- P15: Credit Reject — Authorized Person
            jsonb_build_object(
                'id', 'rule-credit-authorized',
                'name', 'Credit Reject (Authorized Person)',
                'priority', 15,
                'conditions', jsonb_build_object(
                    'logic', 'OR',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'credit_authorized.data.creditScore', 'operator', 'less_than', 'value', 500),
                        jsonb_build_object('field', 'credit_authorized.data.defaults', 'operator', 'greater_than', 'value', 0)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'deny',
                    'message', 'Credit check failed for authorized person',
                    'reason', 'The authorized person has a credit score below 500 or has active defaults. Does not meet lending criteria.'
                )
            ),

            -- P17: Credit Reject — Owner
            jsonb_build_object(
                'id', 'rule-credit-owner',
                'name', 'Credit Reject (Majority Owner)',
                'priority', 17,
                'conditions', jsonb_build_object(
                    'logic', 'OR',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'credit_owner.data.creditScore', 'operator', 'less_than', 'value', 500),
                        jsonb_build_object('field', 'credit_owner.data.defaults', 'operator', 'greater_than', 'value', 0)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'deny',
                    'message', 'Credit check failed for majority owner',
                    'reason', 'The majority beneficial owner has a credit score below 500 or has active defaults. Does not meet lending criteria.'
                )
            ),

            -- ── REVIEW RULES (Priority 20-49) ──────────────────────────

            -- P20: PEP Hit
            jsonb_build_object(
                'id', 'rule-pep',
                'name', 'PEP Hit',
                'priority', 20,
                'conditions', jsonb_build_object(
                    'logic', 'OR',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'screening_authorized.data.pep.hit', 'operator', 'equals', 'value', true),
                        jsonb_build_object('field', 'screening_owner.data.pep.hit', 'operator', 'equals', 'value', true)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'message', 'Politically Exposed Person detected',
                    'reason', 'The authorized person or majority owner is flagged as a Politically Exposed Person (PEP). Enhanced due diligence required.'
                )
            ),

            -- P25: Adverse Media Hit
            jsonb_build_object(
                'id', 'rule-adverse-media',
                'name', 'Adverse Media Hit',
                'priority', 25,
                'conditions', jsonb_build_object(
                    'logic', 'OR',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'screening_authorized.data.adverseMedia.hit', 'operator', 'equals', 'value', true),
                        jsonb_build_object('field', 'screening_owner.data.adverseMedia.hit', 'operator', 'equals', 'value', true)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'message', 'Adverse media flagged',
                    'reason', 'Negative media coverage found for the authorized person or majority owner. Manual review of media articles required.'
                )
            ),

            -- P30: Phone Issue
            jsonb_build_object(
                'id', 'rule-phone-mismatch',
                'name', 'Phone Verification Issue',
                'priority', 30,
                'conditions', jsonb_build_object(
                    'logic', 'OR',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'phone_verification.data.matchesNationalId', 'operator', 'equals', 'value', false),
                        jsonb_build_object('field', 'phone_verification.data.valid', 'operator', 'equals', 'value', false)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'message', 'Phone verification issue detected',
                    'reason', 'The CR contact phone number is either invalid or not registered to the authorized person. Manual verification of contact details required.'
                )
            ),

            -- P35: Low Capital
            jsonb_build_object(
                'id', 'rule-low-capital',
                'name', 'Low Registered Capital',
                'priority', 35,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'cr_verification.data.capitalSAR', 'operator', 'less_than', 'value', 10000)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'message', 'Registered capital below threshold',
                    'reason', 'The company''s registered capital is below SAR 10,000. Manual assessment of business viability required.'
                )
            ),

            -- P40: Low Credit Score (500-649 range)
            jsonb_build_object(
                'id', 'rule-low-credit',
                'name', 'Low Credit Score (Authorized)',
                'priority', 40,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'credit_authorized.data.creditScore', 'operator', 'less_than', 'value', 650),
                        jsonb_build_object('field', 'credit_authorized.data.creditScore', 'operator', 'greater_than_or_equals', 'value', 500)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'message', 'Credit score requires review',
                    'reason', 'The authorized person''s credit score is between 500-649. Meets minimum threshold but requires enhanced review.'
                )
            ),

            -- ── APPROVE RULE (Priority 50) ──────────────────────────────

            -- P50: All Checks Pass
            jsonb_build_object(
                'id', 'rule-approve',
                'name', 'All Checks Pass — Approve',
                'priority', 50,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array(
                        jsonb_build_object('field', 'cr_verification.data.status', 'operator', 'equals', 'value', 'active'),
                        jsonb_build_object('field', 'cr_verification.data.capitalSAR', 'operator', 'greater_than_or_equals', 'value', 10000),
                        jsonb_build_object('field', 'credit_authorized.data.creditScore', 'operator', 'greater_than_or_equals', 'value', 650),
                        jsonb_build_object('field', 'credit_authorized.data.defaults', 'operator', 'equals', 'value', 0),
                        jsonb_build_object('field', 'screening_authorized.data.sanctions.hit', 'operator', 'equals', 'value', false),
                        jsonb_build_object('field', 'screening_authorized.data.pep.hit', 'operator', 'equals', 'value', false),
                        jsonb_build_object('field', 'screening_authorized.data.adverseMedia.hit', 'operator', 'equals', 'value', false),
                        jsonb_build_object('field', 'phone_verification.data.valid', 'operator', 'equals', 'value', true),
                        jsonb_build_object('field', 'phone_verification.data.matchesNationalId', 'operator', 'equals', 'value', true)
                    )
                ),
                'action', jsonb_build_object(
                    'type', 'approve',
                    'message', 'KYB lending verification approved',
                    'reason', 'All checks passed: CR is active with sufficient capital, credit scores meet threshold, no sanctions/PEP/adverse media hits, and phone ownership verified.'
                )
            ),

            -- ── DEFAULT FALLBACK (Priority 99) ──────────────────────────

            -- P99: Default
            jsonb_build_object(
                'id', 'rule-default',
                'name', 'Default Fallback — Review',
                'priority', 99,
                'conditions', jsonb_build_object(
                    'logic', 'AND',
                    'conditions', jsonb_build_array()
                ),
                'action', jsonb_build_object(
                    'type', 'review',
                    'message', 'Manual review required',
                    'reason', 'Verification did not match any automatic decision criteria. Manual review is required by a lending analyst.'
                )
            )
        ),

        -- ====================================================================
        -- SETTINGS
        -- ====================================================================
        'settings', jsonb_build_object(
            'showProgressSteps', true,
            'successMessage', 'Your KYB lending application has been approved! All verification checks passed successfully.',
            'failureMessage', 'Your KYB lending application has been denied. Please review the details below or contact support for more information.',
            'pendingMessage', 'Your application requires additional review by our lending team. You will be contacted within 1-2 business days.',
            'defaultDecision', 'review'
        )
    );

    -- ========================================================================
    -- Clean up existing (idempotent)
    -- ========================================================================

    -- Delete existing form flow with same slug
    EXECUTE format(
        'DELETE FROM %I.form_flows WHERE slug = $1',
        v_tenant_schema
    ) USING 'kyb-lending-verification';

    -- Delete from global slug registry
    DELETE FROM public.form_flow_slugs WHERE slug = 'kyb-lending-verification';

    -- ========================================================================
    -- Insert form flow
    -- ========================================================================

    EXECUTE format(
        'INSERT INTO %I.form_flows (id, name, slug, description, status, config, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())',
        v_tenant_schema
    ) USING
        v_form_flow_id,
        'KYB Lending Verification',
        'kyb-lending-verification',
        'Comprehensive KYB lending verification with deep pipeline chaining. 2 inputs cascade through 4 providers, 7 enrichments, and 13 decision rules. Checks CR status, credit (authorized + owner), sanctions, PEP, adverse media, and phone ownership.',
        'published',
        v_config;

    -- Register slug globally (needed for public URL: /f/kyb-lending-verification)
    INSERT INTO public.form_flow_slugs (slug, tenant_id, form_flow_id, created_at, updated_at)
    VALUES ('kyb-lending-verification', v_tenant_id::uuid, v_form_flow_id, NOW(), NOW())
    ON CONFLICT (slug) DO UPDATE SET
        tenant_id = EXCLUDED.tenant_id,
        form_flow_id = EXCLUDED.form_flow_id,
        updated_at = NOW();

    -- ========================================================================
    -- Configure providers for tenant (so admin can manage them)
    -- ========================================================================
    -- Clean existing Saudi provider configs first (idempotent)
    EXECUTE format(
        'DELETE FROM %I.provider_configs WHERE provider_code IN ($1, $2, $3, $4)',
        v_tenant_schema
    ) USING 'saudi_cr', 'saudi_credit', 'saudi_phone', 'saudi_screening';

    -- Saudi CR
    EXECUTE format(
        'INSERT INTO %I.provider_configs (id, provider_code, name, environment, is_byok, vault_path, status, health_status, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, NOW(), NOW())',
        v_tenant_schema
    ) USING 'saudi_cr', 'Saudi Commercial Registry', 'sandbox', false, NULL, 'active', 'healthy';

    -- Saudi Credit
    EXECUTE format(
        'INSERT INTO %I.provider_configs (id, provider_code, name, environment, is_byok, vault_path, status, health_status, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, NOW(), NOW())',
        v_tenant_schema
    ) USING 'saudi_credit', 'Saudi Credit Bureau', 'sandbox', false, NULL, 'active', 'healthy';

    -- Saudi Phone
    EXECUTE format(
        'INSERT INTO %I.provider_configs (id, provider_code, name, environment, is_byok, vault_path, status, health_status, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, NOW(), NOW())',
        v_tenant_schema
    ) USING 'saudi_phone', 'Saudi Phone Validation', 'sandbox', false, NULL, 'active', 'healthy';

    -- Saudi Screening
    EXECUTE format(
        'INSERT INTO %I.provider_configs (id, provider_code, name, environment, is_byok, vault_path, status, health_status, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, NOW(), NOW())',
        v_tenant_schema
    ) USING 'saudi_screening', 'Saudi Screening Service', 'sandbox', false, NULL, 'active', 'healthy';

    -- ========================================================================
    -- Output summary
    -- ========================================================================

    RAISE NOTICE '';
    RAISE NOTICE '════════════════════════════════════════════════════════════════';
    RAISE NOTICE '  KYB Lending Verification Form Flow Created';
    RAISE NOTICE '════════════════════════════════════════════════════════════════';
    RAISE NOTICE '';
    RAISE NOTICE '  Form Flow ID:  %', v_form_flow_id;
    RAISE NOTICE '  Pipeline 1 ID: % (Entity Verification)', v_pipeline_1_id;
    RAISE NOTICE '  Pipeline 2 ID: % (Person Verification)', v_pipeline_2_id;
    RAISE NOTICE '  Pipeline 3 ID: % (Owner Deep Check)', v_pipeline_3_id;
    RAISE NOTICE '  Tenant:        %', v_tenant_id;
    RAISE NOTICE '  Slug:          kyb-lending-verification';
    RAISE NOTICE '  Status:        published';
    RAISE NOTICE '';
    RAISE NOTICE '  Providers: saudi_cr, saudi_credit, saudi_phone, saudi_screening';
    RAISE NOTICE '  Sections:  3 (1 visible, 2 silent)';
    RAISE NOTICE '  Pipelines: 3 (sequential → parallel → sequential)';
    RAISE NOTICE '  Enrichments: 7 (with deep chaining)';
    RAISE NOTICE '  Rules:     13 (6 DENY, 5 REVIEW, 1 APPROVE, 1 default)';
    RAISE NOTICE '';
    RAISE NOTICE '  Decision Rules:';
    RAISE NOTICE '    P1   DENY    CR Not Found or Error';
    RAISE NOTICE '    P5   DENY    CR Invalid Status';
    RAISE NOTICE '    P10  DENY    Sanctions (Authorized Person)';
    RAISE NOTICE '    P12  DENY    Sanctions (Majority Owner)';
    RAISE NOTICE '    P15  DENY    Credit Reject (Authorized Person)';
    RAISE NOTICE '    P17  DENY    Credit Reject (Majority Owner)';
    RAISE NOTICE '    P20  REVIEW  PEP Hit';
    RAISE NOTICE '    P25  REVIEW  Adverse Media Hit';
    RAISE NOTICE '    P30  REVIEW  Phone Verification Issue';
    RAISE NOTICE '    P35  REVIEW  Low Registered Capital';
    RAISE NOTICE '    P40  REVIEW  Low Credit Score';
    RAISE NOTICE '    P50  APPROVE All Checks Pass';
    RAISE NOTICE '    P99  REVIEW  Default Fallback';
    RAISE NOTICE '';
    RAISE NOTICE '  Test Paths:';
    RAISE NOTICE '    CR 7010000001 + NID 1000000001 → APPROVE';
    RAISE NOTICE '    CR 9999000002 + NID 1000000002 → DENY (expired)';
    RAISE NOTICE '    CR 8888000003 + NID 1000000003 → DENY (cancelled)';
    RAISE NOTICE '    CR 7010000004 + NID 1000000004 → REVIEW (low capital)';
    RAISE NOTICE '    CR 7010000005 + NID 1000000005 → DENY (credit)';
    RAISE NOTICE '    CR 7010000006 + NID 1000000006 → DENY (sanctions)';
    RAISE NOTICE '    CR 7010000007 + NID 1000000007 → REVIEW (PEP)';
    RAISE NOTICE '    CR 7010000008 + NID 1000000008 → REVIEW (media)';
    RAISE NOTICE '    CR 7010000009 + NID 1000000009 → REVIEW (phone)';
    RAISE NOTICE '    CR 7010000010 + NID 1000000010 → DENY (multiple)';
    RAISE NOTICE '    CR 0000000011 + NID 1000000011 → DENY (not found)';
    RAISE NOTICE '    CR 7010000012 + NID 1000000012 → APPROVE (premium)';
    RAISE NOTICE '';
    RAISE NOTICE '  Public URL: /f/kyb-lending-verification';
    RAISE NOTICE '════════════════════════════════════════════════════════════════';
    RAISE NOTICE '';

END $$;

-- ============================================================================
-- Verification Queries
-- ============================================================================

-- Verify form flow was created
SELECT
    id,
    name,
    slug,
    status,
    jsonb_array_length(config->'sections') as sections,
    jsonb_array_length(config->'pipelines') as pipelines,
    jsonb_array_length(config->'decisionRules') as rules,
    created_at
FROM tenant_00000000_0000_0000_0000_000000000001.form_flows
WHERE slug = 'kyb-lending-verification';

-- Verify global slug registry
SELECT slug, tenant_id, form_flow_id FROM public.form_flow_slugs
WHERE slug = 'kyb-lending-verification';

-- Verify provider configs
SELECT provider_code, name, environment, status, health_status
FROM tenant_00000000_0000_0000_0000_000000000001.provider_configs
WHERE provider_code LIKE 'saudi_%'
ORDER BY provider_code;

-- Verify enrichment chain summary
SELECT
    name,
    (config->'pipelines'->0->>'name') as pipeline_1,
    jsonb_array_length(config->'pipelines'->0->'enrichments') as p1_enrichments,
    (config->'pipelines'->1->>'name') as pipeline_2,
    jsonb_array_length(config->'pipelines'->1->'enrichments') as p2_enrichments,
    (config->'pipelines'->2->>'name') as pipeline_3,
    jsonb_array_length(config->'pipelines'->2->'enrichments') as p3_enrichments
FROM tenant_00000000_0000_0000_0000_000000000001.form_flows
WHERE slug = 'kyb-lending-verification';
