-- ============================================================================
-- Seed Mock Veriphone provider for testing
-- ============================================================================
-- This provider connects to the local mock-providers server (localhost:3020)
-- and mimics the Veriphone phone validation API.
--
-- Response structure matches the real Veriphone API from veriphone.io
--
-- Phone patterns determine response type:
-- - Normal numbers: Valid mobile
-- - Starting with 0000: Invalid phone
-- - Starting with 9999: Landline
-- - Starting with 8888: VOIP
-- ============================================================================

-- Delete existing mock_veriphone provider and check types (for clean re-run)
DELETE FROM public.provider_check_types WHERE provider_id IN (SELECT id FROM public.provider_catalog WHERE code = 'mock_veriphone');
DELETE FROM public.provider_catalog WHERE code = 'mock_veriphone';

-- Insert Mock Veriphone provider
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
  'mock-veriphone-provider-0001',
  'mock_veriphone',
  'Mock Veriphone (Testing)',
  'phone',
  'Mock phone number validation API for testing. Connects to local mock server. Response structure matches real Veriphone API. Phone patterns: 0000... = invalid, 9999... = landline, 8888... = voip, others = valid mobile.',
  true,
  '{
    "baseUrl": "http://localhost:3020/veriphone",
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
      "phone_verify": {
        "method": "GET",
        "path": "/v2/verify"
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

-- Insert check type for mock_veriphone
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
  'phone_verify',
  'Phone Number Verification',
  'Validates phone number format, type, carrier, and country. Returns normalized E.164 format.',
  true,
  -- input_fields
  '[
    {
      "name": "phone",
      "label": "Phone Number",
      "type": "text",
      "required": true,
      "placeholder": "+966508665562",
      "helpText": "Phone number in any format (will be normalized). Can be chained from Wathiq contactInfo.mobileNo"
    },
    {
      "name": "default_country",
      "label": "Default Country",
      "type": "text",
      "required": false,
      "placeholder": "SA",
      "helpText": "ISO 3166-1 alpha-2 country code (e.g., SA, US, UK)"
    }
  ]'::jsonb,
  -- rule_fields (with step.data. prefix for rule engine)
  '[
    {"path": "step.data.phone_valid", "type": "boolean", "label": "Phone Valid", "description": "true if phone number is valid"},
    {"path": "step.data.phone_type", "type": "string", "label": "Phone Type", "description": "mobile, landline, voip, or unknown"},
    {"path": "step.data.country", "type": "string", "label": "Country", "description": "Full country name"},
    {"path": "step.data.country_code", "type": "string", "label": "Country Code", "description": "ISO 3166-1 alpha-2 code"},
    {"path": "step.data.country_prefix", "type": "string", "label": "Country Prefix", "description": "International dialing code"},
    {"path": "step.data.carrier", "type": "string", "label": "Carrier", "description": "Mobile carrier name (STC, Mobily, Zain, etc.)"},
    {"path": "step.data.e164", "type": "string", "label": "E.164 Format", "description": "Normalized phone number"},
    {"path": "step.data.international_number", "type": "string", "label": "International Format", "description": "Formatted for display"},
    {"path": "step.data.local_number", "type": "string", "label": "Local Format", "description": "Local number format"}
  ]'::jsonb,
  -- endpoint_config
  '{
    "method": "GET",
    "path": "/v2/verify",
    "queryTemplate": {
      "phone": "{{phone}}",
      "default_country": "{{default_country}}"
    }
  }'::jsonb,
  -- sample_response (matches real Veriphone API structure)
  '{
    "phone_valid": true,
    "phone_type": "mobile",
    "country": "Saudi Arabia",
    "country_code": "SA",
    "country_prefix": "966",
    "carrier": "STC",
    "e164": "+966508665562",
    "international_number": "+966 50 866 5562",
    "local_number": "050 866 5562"
  }'::jsonb,
  NOW(),
  NOW()
FROM public.provider_catalog p
WHERE p.code = 'mock_veriphone';

-- ============================================================================
-- Verify insertion
-- ============================================================================
SELECT
  pc.code AS provider_code,
  pc.name AS provider_name,
  pc.category,
  pc.is_active
FROM public.provider_catalog pc
WHERE pc.code = 'mock_veriphone';

SELECT
  pc.code AS provider_code,
  pct.code AS check_type_code,
  pct.name AS check_type_name,
  pct.is_active
FROM public.provider_check_types pct
JOIN public.provider_catalog pc ON pct.provider_id = pc.id
WHERE pc.code = 'mock_veriphone'
ORDER BY pct.code;

-- ============================================================================
-- Usage Notes
-- ============================================================================
--
-- After running this script, you can:
-- 1. Start the mock-providers server: cd apps/mock-providers && pnpm dev
-- 2. Configure the provider for your tenant via the Admin UI
-- 3. Use in form flow pipelines with chained input mapping:
--    - First enrichment: Wathiq fullinfo
--    - Second enrichment: Veriphone phone_verify
--      - Input mapping: phone -> wathiq.data.contactInfo.mobileNo
--
-- Test URLs:
--   curl "http://localhost:3020/veriphone/v2/verify?phone=+966508665562&key=test"
--   curl "http://localhost:3020/veriphone/v2/verify?phone=+9660000123456&key=test"
-- ============================================================================
