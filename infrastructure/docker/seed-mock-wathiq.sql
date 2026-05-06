-- Seed Mock Wathiq provider for testing
-- This provider connects to the local mock-providers server (localhost:3020)
-- and mimics the REAL Wathiq API behavior with identical response structure
--
-- Response structure matches the production Wathiq API from providers/wathiq.yaml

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
  'Mock Saudi Commercial Registry (Wathiq) API for testing. Connects to local mock server. Response structure matches real Wathiq API. CR number patterns: 0000... = not found, 9999... = expired, 8888... = cancelled, 7777... = under review, others = success.',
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
      },
      "owners": {
        "method": "GET",
        "path": "/owners/{id}"
      },
      "managers": {
        "method": "GET",
        "path": "/managers/{id}"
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

-- Insert check types with input_fields, rule_fields, endpoint_config, and sample_response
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
  -- Check type: info (Basic CR Info) - matches actual Wathiq API
  (
    'info',
    'CR Basic Info',
    'Basic commercial registration lookup - company name, status',
    -- input_fields
    '[
      {
        "name": "id",
        "label": "CR National Number",
        "type": "text",
        "required": true,
        "placeholder": "7013995753",
        "helpText": "10-digit Saudi Commercial Registration national number"
      }
    ]',
    -- rule_fields (RAW API fields with step.data. prefix - matches wathiq_new)
    '[
      {"path": "step.data.crNationalNumber", "type": "string", "label": "Cr National Number"},
      {"path": "step.data.crNumber", "type": "string", "label": "Cr Number"},
      {"path": "step.data.name", "type": "string", "label": "Name"},
      {"path": "step.data.status", "type": "object", "label": "Status"},
      {"path": "step.data.status.id", "type": "number", "label": "Status Id"},
      {"path": "step.data.status.name", "type": "string", "label": "Status Name"}
    ]',
    -- endpoint_config (no fieldMappings - raw response is used directly)
    '{
      "method": "GET",
      "path": "/info/{id}"
    }',
    -- sample_response (RAW API response structure - matches actual Wathiq API)
    '{
      "crNationalNumber": "7013995753",
      "name": "شركة نقطة انسيابية لتقنية المعلومات",
      "status": {
        "id": 1,
        "name": "نشط"
      },
      "crNumber": "2052100339"
    }'
  ),
  -- Check type: fullinfo (CR Full Details) - matches actual Wathiq API
  (
    'fullinfo',
    'CR Full Details',
    'Full commercial registration with contact info, parties, capital - matches actual Wathiq API structure',
    -- input_fields
    '[
      {
        "name": "id",
        "label": "CR National Number",
        "type": "text",
        "required": true,
        "placeholder": "7013995753",
        "helpText": "10-digit Saudi Commercial Registration national number"
      }
    ]',
    -- rule_fields (RAW API fields with step.data. prefix - matches wathiq_new)
    '[
      {"path": "step.data.crNationalNumber", "type": "string", "label": "Cr National Number"},
      {"path": "step.data.crNumber", "type": "string", "label": "Cr Number"},
      {"path": "step.data.versionNo", "type": "number", "label": "Version No"},
      {"path": "step.data.name", "type": "string", "label": "Name"},
      {"path": "step.data.nameLangId", "type": "number", "label": "Name Lang Id"},
      {"path": "step.data.nameLangDesc", "type": "string", "label": "Name Lang Desc"},
      {"path": "step.data.crCapital", "type": "number", "label": "Cr Capital"},
      {"path": "step.data.companyDuration", "type": "number", "label": "Company Duration"},
      {"path": "step.data.isMain", "type": "boolean", "label": "Is Main"},
      {"path": "step.data.issueDateGregorian", "type": "date", "label": "Issue Date Gregorian"},
      {"path": "step.data.issueDateHijri", "type": "date", "label": "Issue Date Hijri"},
      {"path": "step.data.mainCrNationalNumber", "type": "string", "label": "Main Cr National Number"},
      {"path": "step.data.mainCrNumber", "type": "string", "label": "Main Cr Number"},
      {"path": "step.data.inLiquidationProcess", "type": "boolean", "label": "In Liquidation Process"},
      {"path": "step.data.hasEcommerce", "type": "boolean", "label": "Has Ecommerce"},
      {"path": "step.data.headquarterCityId", "type": "number", "label": "Headquarter City Id"},
      {"path": "step.data.headquarterCityName", "type": "string", "label": "Headquarter City Name"},
      {"path": "step.data.isLicenseBased", "type": "boolean", "label": "Is License Based"},
      {"path": "step.data.licenseIssuerNationalNumber", "type": "string", "label": "License Issuer National Number"},
      {"path": "step.data.licenseIssuerName", "type": "string", "label": "License Issuer Name"},
      {"path": "step.data.partnersNationalityId", "type": "number", "label": "Partners Nationality Id"},
      {"path": "step.data.partnersNationalityName", "type": "string", "label": "Partners Nationality Name"},
      {"path": "step.data.entityType", "type": "object", "label": "Entity Type"},
      {"path": "step.data.entityType.id", "type": "number", "label": "Entity Type Id"},
      {"path": "step.data.entityType.name", "type": "string", "label": "Entity Type Name"},
      {"path": "step.data.entityType.formId", "type": "number", "label": "Entity Type Form Id"},
      {"path": "step.data.entityType.formName", "type": "string", "label": "Entity Type Form Name"},
      {"path": "step.data.entityType.characters", "type": "array", "label": "Entity Type Characters"},
      {"path": "step.data.status", "type": "object", "label": "Status"},
      {"path": "step.data.status.id", "type": "number", "label": "Status Id"},
      {"path": "step.data.status.name", "type": "string", "label": "Status Name"},
      {"path": "step.data.status.confirmationDate", "type": "object", "label": "Status Confirmation Date"},
      {"path": "step.data.status.confirmationDate.gregorian", "type": "date", "label": "Confirmation Date Gregorian"},
      {"path": "step.data.status.confirmationDate.hijri", "type": "date", "label": "Confirmation Date Hijri"},
      {"path": "step.data.status.reactivationDate", "type": "object", "label": "Status Reactivation Date"},
      {"path": "step.data.status.suspensionDate", "type": "object", "label": "Status Suspension Date"},
      {"path": "step.data.status.deletionDate", "type": "object", "label": "Status Deletion Date"},
      {"path": "step.data.contactInfo", "type": "object", "label": "Contact Info"},
      {"path": "step.data.contactInfo.phoneNo", "type": "string", "label": "Contact Info Phone No"},
      {"path": "step.data.contactInfo.mobileNo", "type": "string", "label": "Contact Info Mobile No"},
      {"path": "step.data.contactInfo.email", "type": "string", "label": "Contact Info Email"},
      {"path": "step.data.contactInfo.websiteUrl", "type": "string", "label": "Contact Info Website Url"},
      {"path": "step.data.capital", "type": "object", "label": "Capital"},
      {"path": "step.data.capital.currencyId", "type": "number", "label": "Capital Currency Id"},
      {"path": "step.data.capital.currencyName", "type": "string", "label": "Capital Currency Name"},
      {"path": "step.data.capital.contributionCapital", "type": "object", "label": "Capital Contribution Capital"},
      {"path": "step.data.capital.contributionCapital.typeId", "type": "number", "label": "Contribution Capital Type Id"},
      {"path": "step.data.capital.contributionCapital.typeName", "type": "string", "label": "Contribution Capital Type Name"},
      {"path": "step.data.capital.contributionCapital.cashCapital", "type": "number", "label": "Contribution Capital Cash Capital"},
      {"path": "step.data.capital.contributionCapital.inKindCapital", "type": "number", "label": "Contribution Capital In Kind Capital"},
      {"path": "step.data.capital.contributionCapital.contributionValue", "type": "number", "label": "Contribution Capital Contribution Value"},
      {"path": "step.data.capital.contributionCapital.totalCashContribution", "type": "number", "label": "Contribution Capital Total Cash Contribution"},
      {"path": "step.data.capital.contributionCapital.totalInKindContribution", "type": "number", "label": "Contribution Capital Total In Kind Contribution"},
      {"path": "step.data.fiscalYear", "type": "object", "label": "Fiscal Year"},
      {"path": "step.data.fiscalYear.isFirst", "type": "boolean", "label": "Fiscal Year Is First"},
      {"path": "step.data.fiscalYear.calendarTypeId", "type": "number", "label": "Fiscal Year Calendar Type Id"},
      {"path": "step.data.fiscalYear.calendarTypeName", "type": "string", "label": "Fiscal Year Calendar Type Name"},
      {"path": "step.data.fiscalYear.endMonth", "type": "number", "label": "Fiscal Year End Month"},
      {"path": "step.data.fiscalYear.endDay", "type": "number", "label": "Fiscal Year End Day"},
      {"path": "step.data.fiscalYear.endYear", "type": "number", "label": "Fiscal Year End Year"},
      {"path": "step.data.parties", "type": "array", "label": "Parties"},
      {"path": "step.data.parties[].name", "type": "string", "label": "Party Name"},
      {"path": "step.data.parties[].typeId", "type": "number", "label": "Party Type Id"},
      {"path": "step.data.parties[].typeName", "type": "string", "label": "Party Type Name"},
      {"path": "step.data.parties[].identity", "type": "object", "label": "Party Identity"},
      {"path": "step.data.parties[].identity.id", "type": "string", "label": "Identity Id"},
      {"path": "step.data.parties[].identity.typeId", "type": "number", "label": "Identity Type Id"},
      {"path": "step.data.parties[].identity.typeName", "type": "string", "label": "Identity Type Name"},
      {"path": "step.data.parties[].partnership", "type": "array", "label": "Party Partnership"},
      {"path": "step.data.parties[].partnership[].id", "type": "number", "label": "Partnership Id"},
      {"path": "step.data.parties[].partnership[].name", "type": "string", "label": "Partnership Name"},
      {"path": "step.data.parties[].partnerShare", "type": "object", "label": "Party Partner Share"},
      {"path": "step.data.parties[].partnerShare.cashContributionCount", "type": "number", "label": "Partner Share Cash Contribution Count"},
      {"path": "step.data.parties[].partnerShare.inKindContributionCount", "type": "number", "label": "Partner Share In Kind Contribution Count"},
      {"path": "step.data.parties[].partnerShare.totalContributionCount", "type": "number", "label": "Partner Share Total Contribution Count"},
      {"path": "step.data.parties[].nationality", "type": "object", "label": "Party Nationality"},
      {"path": "step.data.parties[].nationality.id", "type": "number", "label": "Nationality Id"},
      {"path": "step.data.parties[].nationality.name", "type": "string", "label": "Nationality Name"},
      {"path": "step.data.parties[].crNumber", "type": "string", "label": "Party Cr Number"},
      {"path": "step.data.parties[].licenseNo", "type": "string", "label": "Party License No"},
      {"path": "step.data.management", "type": "object", "label": "Management"},
      {"path": "step.data.management.structureId", "type": "number", "label": "Management Structure Id"},
      {"path": "step.data.management.structureName", "type": "string", "label": "Management Structure Name"},
      {"path": "step.data.management.managers", "type": "array", "label": "Management Managers"},
      {"path": "step.data.management.managers[].name", "type": "string", "label": "Manager Name"},
      {"path": "step.data.management.managers[].typeId", "type": "number", "label": "Manager Type Id"},
      {"path": "step.data.management.managers[].typeName", "type": "string", "label": "Manager Type Name"},
      {"path": "step.data.management.managers[].isLicensed", "type": "boolean", "label": "Manager Is Licensed"},
      {"path": "step.data.management.managers[].identity", "type": "object", "label": "Manager Identity"},
      {"path": "step.data.management.managers[].identity.id", "type": "string", "label": "Manager Identity Id"},
      {"path": "step.data.management.managers[].identity.typeId", "type": "number", "label": "Manager Identity Type Id"},
      {"path": "step.data.management.managers[].identity.typeName", "type": "string", "label": "Manager Identity Type Name"},
      {"path": "step.data.management.managers[].nationality", "type": "object", "label": "Manager Nationality"},
      {"path": "step.data.management.managers[].nationality.id", "type": "number", "label": "Manager Nationality Id"},
      {"path": "step.data.management.managers[].nationality.name", "type": "string", "label": "Manager Nationality Name"},
      {"path": "step.data.management.managers[].positions", "type": "array", "label": "Manager Positions"},
      {"path": "step.data.liquidators", "type": "array", "label": "Liquidators"},
      {"path": "step.data.activities", "type": "array", "label": "Activities"},
      {"path": "step.data.activities[].id", "type": "string", "label": "Activity Id"},
      {"path": "step.data.activities[].name", "type": "string", "label": "Activity Name"}
    ]',
    -- endpoint_config (no fieldMappings - raw response is used directly)
    '{
      "method": "GET",
      "path": "/fullinfo/{id}"
    }',
    -- sample_response (RAW API response structure - matches ACTUAL Wathiq API from wathiq_new)
    '{
      "name": "شركة نقطة انسيابية لتقنية المعلومات",
      "isMain": true,
      "status": {
        "id": 1,
        "name": "نشط",
        "deletionDate": {},
        "suspensionDate": {},
        "confirmationDate": {
          "hijri": "20-02-1448",
          "gregorian": "2026-08-03"
        },
        "reactivationDate": {}
      },
      "capital": {
        "currencyId": 1,
        "currencyName": "ريال سعودي",
        "stockCapital": {},
        "contributionCapital": {
          "typeId": 1,
          "typeName": "نقدي",
          "cashCapital": 25000,
          "inKindCapital": 0,
          "contributionValue": 1,
          "totalCashContribution": 25000,
          "totalInKindContribution": 0
        }
      },
      "parties": [
        {
          "name": "عبدالرحمن محمد زيد الزيد",
          "typeId": 1,
          "crNumber": null,
          "identity": {
            "id": "1092121571",
            "typeId": 1,
            "typeName": "هوية وطنية"
          },
          "typeName": "فرد سعودي",
          "licenseNo": null,
          "nationality": {
            "id": 113,
            "name": "السعودية"
          },
          "partnership": [
            {
              "id": 1,
              "name": "شريك برأس المال"
            }
          ],
          "partnerShare": {
            "cashContributionCount": 12500,
            "totalContributionCount": 12500,
            "inKindContributionCount": 0
          }
        },
        {
          "name": "حمد مقبل حمد المقبل",
          "typeId": 1,
          "crNumber": null,
          "identity": {
            "id": "1077677324",
            "typeId": 1,
            "typeName": "هوية وطنية"
          },
          "typeName": "فرد سعودي",
          "licenseNo": null,
          "nationality": {
            "id": 113,
            "name": "السعودية"
          },
          "partnership": [
            {
              "id": 1,
              "name": "شريك برأس المال"
            }
          ],
          "partnerShare": {
            "cashContributionCount": 12500,
            "totalContributionCount": 12500,
            "inKindContributionCount": 0
          }
        }
      ],
      "crNumber": "2052100339",
      "crCapital": 25000,
      "eCommerce": {},
      "versionNo": 3,
      "activities": [
        {
          "id": "620101",
          "name": "تحليل النظم"
        },
        {
          "id": "620104",
          "name": "تصميم واجهة وتجربة المستخدم"
        },
        {
          "id": "620111",
          "name": "تطوير التطبيقات"
        },
        {
          "id": "620113",
          "name": "تقنيات الذكاء الاصطناعي"
        },
        {
          "id": "620214",
          "name": "الأمن السيبراني"
        },
        {
          "id": "702012",
          "name": "التحقق من صحة الوثائق والمستندات والبيانات"
        }
      ],
      "entityType": {
        "id": 1,
        "name": "شركة",
        "formId": 1,
        "formName": "ذات مسؤولية محدودة",
        "characters": []
      },
      "fiscalYear": {
        "endDay": 29,
        "endYear": null,
        "isFirst": null,
        "endMonth": 12,
        "calendarTypeId": 2,
        "calendarTypeName": "ميلادي"
      },
      "management": {
        "managers": [
          {
            "name": "حمد مقبل حمد المقبل",
            "typeId": 1,
            "identity": {
              "id": "1077677324",
              "typeId": 1,
              "typeName": "هوية وطنية"
            },
            "typeName": "فرد سعودي",
            "positions": [],
            "isLicensed": false,
            "nationality": {
              "id": 113,
              "name": "السعودية"
            }
          },
          {
            "name": "عبدالرحمن محمد زيد الزيد",
            "typeId": 1,
            "identity": {
              "id": "1092121571",
              "typeId": 1,
              "typeName": "هوية وطنية"
            },
            "typeName": "فرد سعودي",
            "positions": [],
            "isLicensed": false,
            "nationality": {
              "id": 113,
              "name": "السعودية"
            }
          },
          {
            "name": "غاده عبدالعزيز عبدالرحمن بن فرحان",
            "typeId": 1,
            "identity": {
              "id": "1091360329",
              "typeId": 1,
              "typeName": "هوية وطنية"
            },
            "typeName": "فرد سعودي",
            "positions": [],
            "isLicensed": false,
            "nationality": {
              "id": 113,
              "name": "السعودية"
            }
          },
          {
            "name": "هاني احمد ياسين الخياري",
            "typeId": 1,
            "identity": {
              "id": "1073042663",
              "typeId": 1,
              "typeName": "هوية وطنية"
            },
            "typeName": "فرد سعودي",
            "positions": [],
            "isLicensed": false,
            "nationality": {
              "id": 113,
              "name": "السعودية"
            }
          }
        ],
        "structureId": 2,
        "structureName": "مديران فأكثر"
      },
      "nameLangId": 1,
      "contactInfo": {
        "email": "hamad@leannode.com",
        "phoneNo": "0114115553",
        "mobileNo": "00966542345666",
        "websiteUrl": null
      },
      "liquidators": [],
      "hasEcommerce": false,
      "mainCrNumber": null,
      "nameLangDesc": "اللغة العربية",
      "isLicenseBased": false,
      "issueDateHijri": "03-04-1437",
      "companyDuration": 0,
      "crNationalNumber": "7013995753",
      "headquarterCityId": 3,
      "licenseIssuerName": null,
      "issueDateGregorian": "2016-01-13",
      "headquarterCityName": "الرياض",
      "inLiquidationProcess": false,
      "mainCrNationalNumber": null,
      "partnersNationalityId": 1,
      "partnersNationalityName": "سعودية",
      "licenseIssuerNationalNumber": null
    }'
  ),
  -- Check type: status (CR Status Only) - matches actual Wathiq API
  (
    'status',
    'CR Status',
    'Quick check of CR status only',
    -- input_fields
    '[
      {
        "name": "id",
        "label": "CR National Number",
        "type": "text",
        "required": true,
        "placeholder": "7013995753",
        "helpText": "10-digit Saudi Commercial Registration national number"
      }
    ]',
    -- rule_fields (RAW API fields with step.data. prefix - matches wathiq_new)
    '[
      {"path": "step.data.id", "type": "number", "label": "Id"},
      {"path": "step.data.name", "type": "string", "label": "Name"}
    ]',
    -- endpoint_config (no fieldMappings - raw response is used directly)
    '{
      "method": "GET",
      "path": "/status/{id}"
    }',
    -- sample_response (returns just status object - matches actual Wathiq API)
    '{
      "id": 1,
      "name": "نشط"
    }'
  ),
  -- Check type: owners (CR Owners/Partners) - matches actual Wathiq API
  (
    'owners',
    'CR Owners/Partners',
    'Get owners and shareholders of a CR',
    -- input_fields
    '[
      {
        "name": "id",
        "label": "CR National Number",
        "type": "text",
        "required": true,
        "placeholder": "7013995753",
        "helpText": "10-digit Saudi Commercial Registration national number"
      }
    ]',
    -- rule_fields (RAW API fields with step.data. prefix - matches wathiq_new parties check type)
    '[
      {"path": "step.data.name", "type": "string", "label": "Name"},
      {"path": "step.data.typeId", "type": "number", "label": "Type Id"},
      {"path": "step.data.typeName", "type": "string", "label": "Type Name"},
      {"path": "step.data.identity", "type": "object", "label": "Identity"},
      {"path": "step.data.identity.id", "type": "string", "label": "Identity Id"},
      {"path": "step.data.identity.typeId", "type": "number", "label": "Identity Type Id"},
      {"path": "step.data.identity.typeName", "type": "string", "label": "Identity Type Name"},
      {"path": "step.data.partnership", "type": "array", "label": "Partnership"},
      {"path": "step.data.partnership[].id", "type": "number", "label": "Partnership Id"},
      {"path": "step.data.partnership[].name", "type": "string", "label": "Partnership Name"},
      {"path": "step.data.partnerShare", "type": "object", "label": "Partner Share"},
      {"path": "step.data.partnerShare.cashContributionCount", "type": "number", "label": "Partner Share Cash Contribution Count"},
      {"path": "step.data.partnerShare.inKindContributionCount", "type": "number", "label": "Partner Share In Kind Contribution Count"},
      {"path": "step.data.partnerShare.totalContributionCount", "type": "number", "label": "Partner Share Total Contribution Count"},
      {"path": "step.data.nationality", "type": "object", "label": "Nationality"},
      {"path": "step.data.nationality.id", "type": "number", "label": "Nationality Id"},
      {"path": "step.data.nationality.name", "type": "string", "label": "Nationality Name"},
      {"path": "step.data.crNumber", "type": "string", "label": "Cr Number"},
      {"path": "step.data.licenseNo", "type": "string", "label": "License No"}
    ]',
    -- endpoint_config (no fieldMappings - raw response is used directly)
    '{
      "method": "GET",
      "path": "/owners/{id}"
    }',
    -- sample_response (returns array directly - matches actual Wathiq API)
    '[
      {
        "name": "عبدالرحمن محمد زيد الزيد",
        "typeId": 1,
        "crNumber": null,
        "identity": {
          "id": "1092121571",
          "typeId": 1,
          "typeName": "هوية وطنية"
        },
        "typeName": "فرد سعودي",
        "licenseNo": null,
        "nationality": {
          "id": 113,
          "name": "السعودية"
        },
        "partnership": [
          {
            "id": 1,
            "name": "شريك برأس المال"
          }
        ],
        "partnerShare": {
          "cashContributionCount": 12500,
          "totalContributionCount": 12500,
          "inKindContributionCount": 0
        }
      },
      {
        "name": "حمد مقبل حمد المقبل",
        "typeId": 1,
        "crNumber": null,
        "identity": {
          "id": "1077677324",
          "typeId": 1,
          "typeName": "هوية وطنية"
        },
        "typeName": "فرد سعودي",
        "licenseNo": null,
        "nationality": {
          "id": 113,
          "name": "السعودية"
        },
        "partnership": [
          {
            "id": 1,
            "name": "شريك برأس المال"
          }
        ],
        "partnerShare": {
          "cashContributionCount": 12500,
          "totalContributionCount": 12500,
          "inKindContributionCount": 0
        }
      }
    ]'
  ),
  -- Check type: managers (CR Managers/Directors) - matches actual Wathiq API
  (
    'managers',
    'CR Managers/Directors',
    'Get managers and directors of a CR',
    -- input_fields
    '[
      {
        "name": "id",
        "label": "CR National Number",
        "type": "text",
        "required": true,
        "placeholder": "7013995753",
        "helpText": "10-digit Saudi Commercial Registration national number"
      }
    ]',
    -- rule_fields (RAW API fields with step.data. prefix - matches wathiq_new managers check type)
    '[
      {"path": "step.data.name", "type": "string", "label": "Name"},
      {"path": "step.data.typeId", "type": "number", "label": "Type Id"},
      {"path": "step.data.typeName", "type": "string", "label": "Type Name"},
      {"path": "step.data.isLicensed", "type": "boolean", "label": "Is Licensed"},
      {"path": "step.data.identity", "type": "object", "label": "Identity"},
      {"path": "step.data.identity.id", "type": "string", "label": "Identity Id"},
      {"path": "step.data.identity.typeId", "type": "number", "label": "Identity Type Id"},
      {"path": "step.data.identity.typeName", "type": "string", "label": "Identity Type Name"},
      {"path": "step.data.nationality", "type": "object", "label": "Nationality"},
      {"path": "step.data.nationality.id", "type": "number", "label": "Nationality Id"},
      {"path": "step.data.nationality.name", "type": "string", "label": "Nationality Name"},
      {"path": "step.data.positions", "type": "array", "label": "Positions"},
      {"path": "step.data.positions[].id", "type": "number", "label": "Position Id"},
      {"path": "step.data.positions[].name", "type": "string", "label": "Position Name"}
    ]',
    -- endpoint_config (no fieldMappings - raw response is used directly)
    '{
      "method": "GET",
      "path": "/managers/{id}"
    }',
    -- sample_response (returns array directly - matches actual Wathiq API)
    '[
      {
        "name": "حمد مقبل حمد المقبل",
        "typeId": 1,
        "identity": {
          "id": "1077677324",
          "typeId": 1,
          "typeName": "هوية وطنية"
        },
        "typeName": "فرد سعودي",
        "positions": [],
        "isLicensed": false,
        "nationality": {
          "id": 113,
          "name": "السعودية"
        }
      },
      {
        "name": "عبدالرحمن محمد زيد الزيد",
        "typeId": 1,
        "identity": {
          "id": "1092121571",
          "typeId": 1,
          "typeName": "هوية وطنية"
        },
        "typeName": "فرد سعودي",
        "positions": [],
        "isLicensed": false,
        "nationality": {
          "id": 113,
          "name": "السعودية"
        }
      },
      {
        "name": "غاده عبدالعزيز عبدالرحمن بن فرحان",
        "typeId": 1,
        "identity": {
          "id": "1091360329",
          "typeId": 1,
          "typeName": "هوية وطنية"
        },
        "typeName": "فرد سعودي",
        "positions": [],
        "isLicensed": false,
        "nationality": {
          "id": 113,
          "name": "السعودية"
        }
      },
      {
        "name": "هاني احمد ياسين الخياري",
        "typeId": 1,
        "identity": {
          "id": "1073042663",
          "typeId": 1,
          "typeName": "هوية وطنية"
        },
        "typeName": "فرد سعودي",
        "positions": [],
        "isLicensed": false,
        "nationality": {
          "id": 113,
          "name": "السعودية"
        }
      }
    ]'
  )
) AS v(code, name, description, input_fields, rule_fields, endpoint_config, sample_response)
WHERE p.code = 'mock_wathiq';

-- Verify insertion
SELECT
  pc.code AS provider_code,
  pc.name AS provider_name,
  pc.category,
  pc.is_active
FROM public.provider_catalog pc
WHERE pc.code = 'mock_wathiq';

SELECT
  pc.code AS provider_code,
  pct.code AS check_type_code,
  pct.name AS check_type_name,
  pct.is_active
FROM public.provider_check_types pct
JOIN public.provider_catalog pc ON pct.provider_id = pc.id
WHERE pc.code = 'mock_wathiq'
ORDER BY pct.code;
