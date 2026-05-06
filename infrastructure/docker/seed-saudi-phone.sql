-- ============================================================================
-- Seed Saudi Phone Validation provider for KYB Lending flow
-- ============================================================================
-- Connects to mock-providers server at localhost:3020/saudi-phone
-- Provides phone validation and ownership matching
--
-- Test paths keyed by nationalId:
--   1000000001 → Valid mobile, matches ID
--   1000000009 → Valid mobile, DOES NOT match ID (wrong owner)
--   1000000010 → Invalid phone
-- ============================================================================

-- Clean existing
DELETE FROM public.provider_check_types WHERE provider_id IN (SELECT id FROM public.provider_catalog WHERE code = 'saudi_phone');
DELETE FROM public.provider_catalog WHERE code = 'saudi_phone';

-- Insert Saudi Phone provider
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
  'saudi-phone-provider-00001',
  'saudi_phone',
  'Saudi Phone Validation',
  'phone',
  'Saudi phone number validation API — checks validity, carrier, type, and ownership match against national ID. Used in KYB lending to verify the CR contact phone matches the authorized person.',
  true,
  '{
    "baseUrl": "http://localhost:3020/saudi-phone",
    "auth": {
      "type": "api_key",
      "location": "query",
      "keyName": "key",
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
        "path": "/verify"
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

-- Insert check type: verify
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
  'verify',
  'Phone Verification',
  'Validates phone number format, type, carrier, and checks if registered to the given national ID holder',
  true,
  -- input_fields
  '[
    {
      "name": "phone",
      "label": "Phone Number",
      "type": "text",
      "required": true,
      "placeholder": "+966501000001",
      "helpText": "Phone number in any format (will be normalized). Can be chained from CR contact info."
    },
    {
      "name": "nationalId",
      "label": "National ID",
      "type": "text",
      "required": false,
      "placeholder": "1000000001",
      "helpText": "National ID to check ownership match"
    }
  ]'::jsonb,
  -- rule_fields
  '[
    {"path": "step.data.phone", "type": "string", "label": "Phone Number"},
    {"path": "step.data.valid", "type": "boolean", "label": "Phone Valid"},
    {"path": "step.data.type", "type": "string", "label": "Phone Type", "description": "mobile, landline, or voip"},
    {"path": "step.data.carrier", "type": "string", "label": "Carrier"},
    {"path": "step.data.registeredTo", "type": "string", "label": "Registered To"},
    {"path": "step.data.matchesNationalId", "type": "boolean", "label": "Matches National ID"},
    {"path": "step.data.countryCode", "type": "string", "label": "Country Code"},
    {"path": "step.data.e164", "type": "string", "label": "E.164 Format"}
  ]'::jsonb,
  -- endpoint_config with queryTemplate and fieldMappings
  '{
    "method": "GET",
    "path": "/verify",
    "queryTemplate": {
      "phone": "{{phone}}",
      "nationalId": "{{nationalId}}"
    },
    "fieldMappings": [
      {"source": "phone", "target": "phone"},
      {"source": "valid", "target": "valid", "transform": "boolean"},
      {"source": "type", "target": "type"},
      {"source": "carrier", "target": "carrier"},
      {"source": "registeredTo", "target": "registeredTo"},
      {"source": "matchesNationalId", "target": "matchesNationalId", "transform": "boolean"},
      {"source": "countryCode", "target": "countryCode"},
      {"source": "e164", "target": "e164"}
    ]
  }'::jsonb,
  -- sample_response
  '{
    "phone": "+966501000001",
    "valid": true,
    "type": "mobile",
    "carrier": "STC",
    "registeredTo": "Abdulrahman Mohammed Al-Ahmad",
    "matchesNationalId": true,
    "countryCode": "SA",
    "e164": "+966501000001"
  }'::jsonb,
  NOW(),
  NOW()
FROM public.provider_catalog p
WHERE p.code = 'saudi_phone';

-- Verify
SELECT pc.code, pc.name, pc.category FROM public.provider_catalog pc WHERE pc.code = 'saudi_phone';
SELECT pc.code AS provider, pct.code AS check_type, pct.name FROM public.provider_check_types pct
JOIN public.provider_catalog pc ON pct.provider_id = pc.id WHERE pc.code = 'saudi_phone';
