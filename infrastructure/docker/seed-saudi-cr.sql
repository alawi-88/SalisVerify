-- ============================================================================
-- Seed Saudi CR (Commercial Registry) provider for KYB Lending flow
-- ============================================================================
-- Connects to mock-providers server at localhost:3020/saudi-cr
-- Provides CR verification and UBO (Ultimate Beneficial Owner) lookup
--
-- Test CR numbers:
--   7010000001 → Active, 500K capital (happy path)
--   9999000002 → Expired
--   8888000003 → Cancelled
--   0000000011 → Not found (404)
-- ============================================================================

-- Clean existing
DELETE FROM public.provider_check_types WHERE provider_id IN (SELECT id FROM public.provider_catalog WHERE code = 'saudi_cr');
DELETE FROM public.provider_catalog WHERE code = 'saudi_cr';

-- Insert Saudi CR provider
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
  'saudi-cr-provider-00000001',
  'saudi_cr',
  'Saudi Commercial Registry',
  'government',
  'Saudi Commercial Registry (CR) API — business verification and UBO lookup. CR patterns: 0000=not found, 9999=expired, 8888=cancelled, 7777=under review, 7010=active test paths.',
  true,
  '{
    "baseUrl": "http://localhost:3020/saudi-cr",
    "auth": {
      "type": "api_key",
      "location": "header",
      "keyName": "x-api-key",
      "valueTemplate": "{{api_key}}"
    },
    "timeout": 10000,
    "retry": {
      "maxAttempts": 3,
      "delayMs": 500,
      "backoffMultiplier": 2
    },
    "checkTypes": {
      "verify": {
        "method": "GET",
        "path": "/verify/{crNumber}"
      },
      "ubos": {
        "method": "GET",
        "path": "/ubos/{crNumber}"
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

-- Insert check types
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
  v.code,
  v.name,
  v.description,
  true,
  v.input_fields::jsonb,
  v.rule_fields::jsonb,
  v.endpoint_config::jsonb,
  v.sample_response::jsonb,
  NOW(),
  NOW()
FROM public.provider_catalog p
CROSS JOIN (VALUES
  -- Check type: verify (CR Verification)
  (
    'verify',
    'CR Verification',
    'Full commercial registration verification — status, capital, contact info, activities',
    -- input_fields
    '[
      {
        "name": "crNumber",
        "label": "CR Number",
        "type": "text",
        "required": true,
        "placeholder": "7010000001",
        "helpText": "10-digit Saudi Commercial Registration number"
      }
    ]',
    -- rule_fields
    '[
      {"path": "step.data.crNumber", "type": "string", "label": "CR Number"},
      {"path": "step.data.companyNameAr", "type": "string", "label": "Company Name (Arabic)"},
      {"path": "step.data.companyNameEn", "type": "string", "label": "Company Name (English)"},
      {"path": "step.data.status", "type": "string", "label": "CR Status"},
      {"path": "step.data.capitalSAR", "type": "number", "label": "Capital (SAR)"},
      {"path": "step.data.cityAr", "type": "string", "label": "City (Arabic)"},
      {"path": "step.data.entityType", "type": "string", "label": "Entity Type"},
      {"path": "step.data.issueDateGregorian", "type": "date", "label": "Issue Date"},
      {"path": "step.data.expiryDateGregorian", "type": "date", "label": "Expiry Date"},
      {"path": "step.data.contactPhone", "type": "string", "label": "Contact Phone"},
      {"path": "step.data.contactEmail", "type": "string", "label": "Contact Email"}
    ]',
    -- endpoint_config with fieldMappings
    '{
      "method": "GET",
      "path": "/verify/{crNumber}",
      "fieldMappings": [
        {"source": "crNumber", "target": "crNumber"},
        {"source": "companyNameAr", "target": "companyNameAr"},
        {"source": "companyNameEn", "target": "companyNameEn"},
        {"source": "status", "target": "status"},
        {"source": "capitalSAR", "target": "capitalSAR", "transform": "number"},
        {"source": "cityAr", "target": "cityAr"},
        {"source": "entityType", "target": "entityType"},
        {"source": "issueDateGregorian", "target": "issueDateGregorian"},
        {"source": "expiryDateGregorian", "target": "expiryDateGregorian"},
        {"source": "contactPhone", "target": "contactPhone"},
        {"source": "contactEmail", "target": "contactEmail"},
        {"source": "activities", "target": "activities"}
      ]
    }',
    -- sample_response
    '{
      "crNumber": "7010000001",
      "companyNameAr": "شركة التقنية المتقدمة",
      "companyNameEn": "Advanced Technology Co",
      "status": "active",
      "capitalSAR": 500000,
      "cityAr": "الرياض",
      "entityType": "LLC",
      "issueDateGregorian": "2019-03-15",
      "expiryDateGregorian": "2029-03-14",
      "contactPhone": "+966501000001",
      "contactEmail": "info@advancedtech.sa",
      "activities": [{"code": "620101", "nameAr": "تحليل النظم", "nameEn": "Systems Analysis"}]
    }'
  ),
  -- Check type: ubos (UBO Lookup)
  (
    'ubos',
    'UBO Lookup',
    'Ultimate Beneficial Owner lookup — owners with national IDs, ownership percentages, roles',
    -- input_fields
    '[
      {
        "name": "crNumber",
        "label": "CR Number",
        "type": "text",
        "required": true,
        "placeholder": "7010000001",
        "helpText": "10-digit Saudi Commercial Registration number"
      }
    ]',
    -- rule_fields
    '[
      {"path": "step.data.crNumber", "type": "string", "label": "CR Number"},
      {"path": "step.data.ubos", "type": "array", "label": "UBOs"},
      {"path": "step.data.ubos[].nationalId", "type": "string", "label": "UBO National ID"},
      {"path": "step.data.ubos[].nameEn", "type": "string", "label": "UBO Name (English)"},
      {"path": "step.data.ubos[].nameAr", "type": "string", "label": "UBO Name (Arabic)"},
      {"path": "step.data.ubos[].ownershipPct", "type": "number", "label": "Ownership %"},
      {"path": "step.data.ubos[].role", "type": "string", "label": "Role"},
      {"path": "step.data.ubos[].nationality", "type": "string", "label": "Nationality"},
      {"path": "step.data.ubos[].isPEP", "type": "boolean", "label": "Is PEP"}
    ]',
    -- endpoint_config with fieldMappings
    '{
      "method": "GET",
      "path": "/ubos/{crNumber}",
      "fieldMappings": [
        {"source": "crNumber", "target": "crNumber"},
        {"source": "ubos", "target": "ubos"}
      ]
    }',
    -- sample_response
    '{
      "crNumber": "7010000001",
      "ubos": [
        {
          "nationalId": "1000000001",
          "nameAr": "عبدالرحمن محمد الأحمد",
          "nameEn": "Abdulrahman Mohammed Al-Ahmad",
          "ownershipPct": 60,
          "role": "owner",
          "nationality": "Saudi",
          "isPEP": false
        },
        {
          "nationalId": "1099999901",
          "nameAr": "فهد سعود العتيبي",
          "nameEn": "Fahad Saud Al-Otaibi",
          "ownershipPct": 40,
          "role": "partner",
          "nationality": "Saudi",
          "isPEP": false
        }
      ]
    }'
  )
) AS v(code, name, description, input_fields, rule_fields, endpoint_config, sample_response)
WHERE p.code = 'saudi_cr';

-- Verify
SELECT pc.code, pc.name, pc.category FROM public.provider_catalog pc WHERE pc.code = 'saudi_cr';
SELECT pc.code AS provider, pct.code AS check_type, pct.name FROM public.provider_check_types pct
JOIN public.provider_catalog pc ON pct.provider_id = pc.id WHERE pc.code = 'saudi_cr' ORDER BY pct.code;
