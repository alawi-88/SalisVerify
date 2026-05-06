-- ============================================================================
-- Seed Saudi Screening (AML/PEP/Media) provider for KYB Lending flow
-- ============================================================================
-- Connects to mock-providers server at localhost:3020/saudi-screening
-- Provides sanctions, PEP, and adverse media screening
--
-- Test paths keyed by nationalId:
--   1000000001 → Clean (no hits)
--   1000000006 → Sanctions hit (OFAC SDN)
--   1000000007 → PEP hit (Deputy Minister)
--   1000000008 → Adverse media hit (fraud investigation)
--   1000000010 → Multiple hits (PEP + adverse media)
-- ============================================================================

-- Clean existing
DELETE FROM public.provider_check_types WHERE provider_id IN (SELECT id FROM public.provider_catalog WHERE code = 'saudi_screening');
DELETE FROM public.provider_catalog WHERE code = 'saudi_screening';

-- Insert Saudi Screening provider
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
  'saudi-screening-prov-001',
  'saudi_screening',
  'Saudi Screening Service',
  'aml',
  'Saudi AML/PEP/Adverse Media screening API — checks sanctions lists, politically exposed persons, and adverse media. Used in KYB lending to screen authorized persons and beneficial owners.',
  true,
  '{
    "baseUrl": "http://localhost:3020/saudi-screening",
    "auth": {
      "type": "api_key",
      "location": "header",
      "keyName": "x-api-key",
      "valueTemplate": "{{api_key}}"
    },
    "timeout": 20000,
    "retry": {
      "maxAttempts": 3,
      "delayMs": 1000,
      "backoffMultiplier": 2
    },
    "checkTypes": {
      "check": {
        "method": "POST",
        "path": "/check"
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

-- Insert check type: check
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
  'check',
  'Full Screening',
  'Comprehensive screening — sanctions lists (OFAC, UN, EU), politically exposed persons (PEP), and adverse media check',
  true,
  -- input_fields
  '[
    {
      "name": "nationalId",
      "label": "National ID",
      "type": "text",
      "required": true,
      "placeholder": "1000000001",
      "helpText": "National ID of the person to screen"
    },
    {
      "name": "fullName",
      "label": "Full Name",
      "type": "text",
      "required": true,
      "placeholder": "Abdulrahman Mohammed Al-Ahmad",
      "helpText": "Full name for screening match. Can be chained from UBO lookup."
    },
    {
      "name": "dateOfBirth",
      "label": "Date of Birth",
      "type": "text",
      "required": false,
      "placeholder": "1985-03-15",
      "helpText": "Optional date of birth to improve match accuracy"
    },
    {
      "name": "nationality",
      "label": "Nationality",
      "type": "text",
      "required": false,
      "placeholder": "Saudi",
      "helpText": "Optional nationality for filtering"
    }
  ]'::jsonb,
  -- rule_fields
  '[
    {"path": "step.data.screeningId", "type": "string", "label": "Screening ID"},
    {"path": "step.data.sanctions.hit", "type": "boolean", "label": "Sanctions Hit"},
    {"path": "step.data.sanctions.lists", "type": "array", "label": "Sanctions Lists"},
    {"path": "step.data.pep.hit", "type": "boolean", "label": "PEP Hit"},
    {"path": "step.data.pep.positions", "type": "array", "label": "PEP Positions"},
    {"path": "step.data.adverseMedia.hit", "type": "boolean", "label": "Adverse Media Hit"},
    {"path": "step.data.adverseMedia.articles", "type": "array", "label": "Adverse Media Articles"}
  ]'::jsonb,
  -- endpoint_config with bodyTemplate and fieldMappings
  '{
    "method": "POST",
    "path": "/check",
    "bodyTemplate": {
      "nationalId": "{{nationalId}}",
      "fullName": "{{fullName}}",
      "dateOfBirth": "{{dateOfBirth}}",
      "nationality": "{{nationality}}"
    },
    "fieldMappings": [
      {"source": "screeningId", "target": "screeningId"},
      {"source": "checkedAt", "target": "checkedAt"},
      {"source": "sanctions.hit", "target": "sanctions.hit", "transform": "boolean"},
      {"source": "sanctions.lists", "target": "sanctions.lists"},
      {"source": "pep.hit", "target": "pep.hit", "transform": "boolean"},
      {"source": "pep.positions", "target": "pep.positions"},
      {"source": "adverseMedia.hit", "target": "adverseMedia.hit", "transform": "boolean"},
      {"source": "adverseMedia.articles", "target": "adverseMedia.articles"}
    ]
  }'::jsonb,
  -- sample_response
  '{
    "screeningId": "SCR-1000000001-20260218",
    "checkedAt": "2026-02-18T12:00:00.000Z",
    "sanctions": {
      "hit": false,
      "lists": []
    },
    "pep": {
      "hit": false,
      "positions": []
    },
    "adverseMedia": {
      "hit": false,
      "articles": []
    }
  }'::jsonb,
  NOW(),
  NOW()
FROM public.provider_catalog p
WHERE p.code = 'saudi_screening';

-- Verify
SELECT pc.code, pc.name, pc.category FROM public.provider_catalog pc WHERE pc.code = 'saudi_screening';
SELECT pc.code AS provider, pct.code AS check_type, pct.name FROM public.provider_check_types pct
JOIN public.provider_catalog pc ON pct.provider_id = pc.id WHERE pc.code = 'saudi_screening';
