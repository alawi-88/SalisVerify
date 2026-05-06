-- ============================================================================
-- Seed Saudi Credit Bureau provider for KYB Lending flow
-- ============================================================================
-- Connects to mock-providers server at localhost:3020/saudi-credit
-- Provides credit reports by national ID
--
-- Test national IDs:
--   1000000001 → Score 780, Grade A (happy path)
--   1000000005 → Score 420, Grade F, 2 defaults (credit reject)
--   1000000010 → Score 450, Grade E, 1 default (multiple issues)
--   1000000012 → Score 820, Grade A (premium)
-- ============================================================================

-- Clean existing
DELETE FROM public.provider_check_types WHERE provider_id IN (SELECT id FROM public.provider_catalog WHERE code = 'saudi_credit');
DELETE FROM public.provider_catalog WHERE code = 'saudi_credit';

-- Insert Saudi Credit Bureau provider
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
  'saudi-credit-provider-0001',
  'saudi_credit',
  'Saudi Credit Bureau',
  'credit_bureau',
  'Saudi Credit Bureau API — credit score, risk grade, exposure, delinquencies, defaults. Used for KYB lending decisions on both authorized person and company owner.',
  true,
  '{
    "baseUrl": "http://localhost:3020/saudi-credit",
    "auth": {
      "type": "api_key",
      "location": "header",
      "keyName": "x-api-key",
      "valueTemplate": "{{api_key}}"
    },
    "timeout": 15000,
    "retry": {
      "maxAttempts": 3,
      "delayMs": 500,
      "backoffMultiplier": 2
    },
    "checkTypes": {
      "report": {
        "method": "POST",
        "path": "/report"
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

-- Insert check type: report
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
  'report',
  'Credit Report',
  'Full credit report — score, risk grade, exposure, active loans, delinquencies, defaults, utilization',
  true,
  -- input_fields
  '[
    {
      "name": "nationalId",
      "label": "National ID",
      "type": "text",
      "required": true,
      "placeholder": "1000000001",
      "helpText": "10-digit Saudi National ID starting with 1"
    }
  ]'::jsonb,
  -- rule_fields
  '[
    {"path": "step.data.nationalId", "type": "string", "label": "National ID"},
    {"path": "step.data.creditScore", "type": "number", "label": "Credit Score"},
    {"path": "step.data.riskGrade", "type": "string", "label": "Risk Grade"},
    {"path": "step.data.totalExposureSAR", "type": "number", "label": "Total Exposure (SAR)"},
    {"path": "step.data.activeLoans", "type": "number", "label": "Active Loans"},
    {"path": "step.data.delinquencies30", "type": "number", "label": "Delinquencies 30 Days"},
    {"path": "step.data.delinquencies90", "type": "number", "label": "Delinquencies 90 Days"},
    {"path": "step.data.bankruptcyFlag", "type": "boolean", "label": "Bankruptcy Flag"},
    {"path": "step.data.defaults", "type": "number", "label": "Defaults"},
    {"path": "step.data.inquiries6m", "type": "number", "label": "Inquiries (6 months)"},
    {"path": "step.data.utilizationPct", "type": "number", "label": "Utilization %"},
    {"path": "step.data.oldestTradeline", "type": "date", "label": "Oldest Tradeline"}
  ]'::jsonb,
  -- endpoint_config with bodyTemplate and fieldMappings
  '{
    "method": "POST",
    "path": "/report",
    "bodyTemplate": {
      "nationalId": "{{nationalId}}"
    },
    "fieldMappings": [
      {"source": "nationalId", "target": "nationalId"},
      {"source": "creditScore", "target": "creditScore", "transform": "number"},
      {"source": "riskGrade", "target": "riskGrade"},
      {"source": "totalExposureSAR", "target": "totalExposureSAR", "transform": "number"},
      {"source": "activeLoans", "target": "activeLoans", "transform": "number"},
      {"source": "delinquencies30", "target": "delinquencies30", "transform": "number"},
      {"source": "delinquencies90", "target": "delinquencies90", "transform": "number"},
      {"source": "bankruptcyFlag", "target": "bankruptcyFlag", "transform": "boolean"},
      {"source": "defaults", "target": "defaults", "transform": "number"},
      {"source": "inquiries6m", "target": "inquiries6m", "transform": "number"},
      {"source": "utilizationPct", "target": "utilizationPct", "transform": "number"},
      {"source": "oldestTradeline", "target": "oldestTradeline"}
    ]
  }'::jsonb,
  -- sample_response
  '{
    "nationalId": "1000000001",
    "creditScore": 780,
    "riskGrade": "A",
    "totalExposureSAR": 150000,
    "activeLoans": 2,
    "delinquencies30": 0,
    "delinquencies90": 0,
    "bankruptcyFlag": false,
    "defaults": 0,
    "inquiries6m": 3,
    "utilizationPct": 25,
    "oldestTradeline": "2015-06-01"
  }'::jsonb,
  NOW(),
  NOW()
FROM public.provider_catalog p
WHERE p.code = 'saudi_credit';

-- Verify
SELECT pc.code, pc.name, pc.category FROM public.provider_catalog pc WHERE pc.code = 'saudi_credit';
SELECT pc.code AS provider, pct.code AS check_type, pct.name FROM public.provider_check_types pct
JOIN public.provider_catalog pc ON pct.provider_id = pc.id WHERE pc.code = 'saudi_credit';
