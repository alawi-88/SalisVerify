#!/usr/bin/env npx ts-node
/**
 * Salis Platform - Provider Lifecycle E2E Test
 * PILOT: Wathiq Commercial Registry
 *
 * This script validates the complete provider lifecycle:
 * 1. Admin Setup - Import Wathiq provider definition with check types
 * 2. Customer Config - Configure BYOK credentials
 * 3. Execution - Run 5 verification scenarios against real Wathiq API
 *
 * Based on: Wathq Commercial Registration API v6.15.0
 * API Base: https://api.wathq.sa/commercial-registration
 * Auth: apiKey header
 *
 * Usage: npx ts-node scripts/e2e/02-provider-lifecycle.ts
 *
 * Environment Variables:
 *   WATHIQ_API_KEY    - Wathiq API key (defaults to MASTER_PLAN value)
 *   TEST_TENANT_ID    - Tenant ID (defaults to test tenant)
 *   TEST_CR_NUMBER    - CR number to test (defaults to 7013995753)
 */

import {
  ProviderTestRunner,
  ProviderDefinition,
  TestScenario,
  CheckTypeDefinition,
  StepRuleDto,
} from '../lib/provider-runner';

// =============================================================================
// CONFIGURATION
// =============================================================================

const TEST_TENANT_ID = process.env.TEST_TENANT_ID || '00000000-0000-0000-0000-000000000001';
const TEST_CR_NUMBER = process.env.TEST_CR_NUMBER || '7013995753';

// From MASTER_PLAN.md
const WATHIQ_API_KEY = process.env.WATHIQ_API_KEY || 'dEKzR1IzZA2aoaLTU1uAecdBy5JFZQeV';

// =============================================================================
// WATHIQ PROVIDER DEFINITION
// Based on: Wathq Commercial Registration API v6.15.0 OpenAPI spec
// =============================================================================

const WATHIQ_CHECK_TYPES: CheckTypeDefinition[] = [
  // 1. Basic Info - GET /info/{id}
  {
    code: 'info',
    name: 'CR Basic Info',
    description: 'Retrieves basic commercial registration data such as dates, status, activities',
    inputFields: [
      { name: 'id', label: 'CR National Number', type: 'text', required: true, placeholder: '7001272475' },
      { name: 'language', label: 'Language', type: 'select', required: false, options: [
        { value: 'ar', label: 'Arabic' },
        { value: 'en', label: 'English' },
      ]},
    ],
    ruleFields: [
      { path: 'crNationalNumber', label: 'CR National Number', type: 'string' },
      { path: 'crNumber', label: 'CR Number', type: 'string' },
      { path: 'name', label: 'Company Name', type: 'string' },
      { path: 'status.id', label: 'Status ID', type: 'string' },
      { path: 'status.name', label: 'Status Name', type: 'string' },
      { path: 'issueDateGregorian', label: 'Issue Date', type: 'date' },
      { path: 'isMain', label: 'Is Main Branch', type: 'boolean' },
      { path: 'hasEcommerce', label: 'Has E-Commerce', type: 'boolean' },
      { path: 'headquarterCityName', label: 'City', type: 'string' },
      { path: 'entityType.name', label: 'Entity Type', type: 'string' },
      { path: 'entityType.formName', label: 'Legal Form', type: 'string' },
      { path: 'activities', label: 'Activities', type: 'array' },
    ],
    endpointConfig: {
      method: 'GET',
      path: '/info/{{id}}',
      queryTemplate: { language: '{{language}}' },
    },
    sampleResponse: {
      crNationalNumber: '7001272475',
      crNumber: '1010711252',
      name: 'شركة اختبار للتجارة',
      status: { id: 1, name: 'فعال' },
      issueDateGregorian: '2002-10-05',
      hasEcommerce: true,
      headquarterCityName: 'الرياض',
      entityType: { id: 1, name: 'شركة', formName: 'ذات مسؤولية محدودة' },
      activities: [{ id: '161090', name: 'أنشطة أخرى خاصة بصناعة نشر الأخشاب' }],
    },
  },

  // 2. Full Info - GET /fullinfo/{id}
  {
    code: 'fullinfo',
    name: 'CR Full Details',
    description: 'Retrieves all commercial registration data including parties, capital, management',
    inputFields: [
      { name: 'id', label: 'CR National Number', type: 'text', required: true },
      { name: 'language', label: 'Language', type: 'select', required: false, options: [
        { value: 'ar', label: 'Arabic' },
        { value: 'en', label: 'English' },
      ]},
    ],
    ruleFields: [
      { path: 'crNationalNumber', label: 'CR National Number', type: 'string' },
      { path: 'crNumber', label: 'CR Number', type: 'string' },
      { path: 'name', label: 'Company Name', type: 'string' },
      { path: 'crCapital', label: 'Capital Amount', type: 'number' },
      { path: 'status.id', label: 'Status ID', type: 'string' },
      { path: 'status.name', label: 'Status Name', type: 'string' },
      { path: 'parties', label: 'Parties/Partners', type: 'array' },
      { path: 'management.managers', label: 'Managers', type: 'array' },
      { path: 'activities', label: 'Activities', type: 'array' },
      { path: 'capital', label: 'Capital Details', type: 'object' },
      { path: 'contactInfo.email', label: 'Email', type: 'string' },
      { path: 'contactInfo.phoneNo', label: 'Phone', type: 'string' },
    ],
    endpointConfig: {
      method: 'GET',
      path: '/fullinfo/{{id}}',
      queryTemplate: { language: '{{language}}' },
    },
    sampleResponse: {
      crNationalNumber: '7001272475',
      crCapital: 150000,
      status: { id: 1, name: 'فعال' },
      parties: [{ name: 'السيد عبدالعزيز احمد', typeId: 11 }],
      management: { managers: [{ name: 'السيد عبدالعزيز احمد' }] },
    },
  },

  // 3. Status - GET /status/{id}
  {
    code: 'status',
    name: 'CR Status Check',
    description: 'Retrieves status of a commercial registration with optional dates',
    inputFields: [
      { name: 'id', label: 'CR National Number', type: 'text', required: true },
      { name: 'language', label: 'Language', type: 'select', required: false, options: [
        { value: 'ar', label: 'Arabic' },
        { value: 'en', label: 'English' },
      ]},
      { name: 'includeDates', label: 'Include Dates', type: 'checkbox', required: false },
    ],
    ruleFields: [
      { path: 'id', label: 'Status ID', type: 'string' },
      { path: 'name', label: 'Status Name', type: 'string' },
      { path: 'confirmationDate.gregorian', label: 'Confirmation Date', type: 'date' },
      { path: 'suspensionDate.gregorian', label: 'Suspension Date', type: 'date' },
      { path: 'deletionDate.gregorian', label: 'Deletion Date', type: 'date' },
    ],
    endpointConfig: {
      method: 'GET',
      path: '/status/{{id}}',
      queryTemplate: { language: '{{language}}', includeDates: '{{includeDates}}' },
    },
    sampleResponse: {
      id: 1,
      name: 'فعال',
      confirmationDate: { gregorian: '2025-04-03' },
    },
  },

  // 4. Owners - GET /owners/{id}
  {
    code: 'owners',
    name: 'CR Owners/Partners',
    description: 'Retrieves the owner of establishment and list of partners with their shares',
    inputFields: [
      { name: 'id', label: 'CR National Number', type: 'text', required: true },
      { name: 'language', label: 'Language', type: 'select', required: false, options: [
        { value: 'ar', label: 'Arabic' },
        { value: 'en', label: 'English' },
      ]},
    ],
    ruleFields: [
      { path: 'name', label: 'Owner Name', type: 'string' },
      { path: 'typeId', label: 'Owner Type ID', type: 'number' },
      { path: 'typeName', label: 'Owner Type', type: 'string' },
      { path: 'identity.id', label: 'Identity Number', type: 'string' },
      { path: 'identity.typeName', label: 'Identity Type', type: 'string' },
      { path: 'partnerShare.cashContributionCount', label: 'Cash Contribution', type: 'number' },
      { path: 'partnerShare.totalContributionCount', label: 'Total Contribution', type: 'number' },
      { path: 'partnership', label: 'Partnership Roles', type: 'array' },
    ],
    endpointConfig: {
      method: 'GET',
      path: '/owners/{{id}}',
      queryTemplate: { language: '{{language}}' },
    },
    sampleResponse: {
      name: 'السيد عبدالعزيز احمد خالد الثنيان',
      typeId: 11,
      typeName: 'جمعية خيرية/ مؤسسة أهلية',
      identity: { id: '1101552388', typeName: 'هوية وطنية' },
      partnerShare: { cashContributionCount: 250, totalContributionCount: 500 },
    },
  },

  // 5. Managers - GET /managers/{id}
  {
    code: 'managers',
    name: 'CR Managers/Directors',
    description: 'Retrieves a list of managers and board of directors if any',
    inputFields: [
      { name: 'id', label: 'CR National Number', type: 'text', required: true },
      { name: 'language', label: 'Language', type: 'select', required: false, options: [
        { value: 'ar', label: 'Arabic' },
        { value: 'en', label: 'English' },
      ]},
    ],
    ruleFields: [
      { path: '[0].name', label: 'Manager Name', type: 'string' },
      { path: '[0].typeId', label: 'Manager Type ID', type: 'number' },
      { path: '[0].typeName', label: 'Manager Type', type: 'string' },
      { path: '[0].isLicensed', label: 'Is Licensed', type: 'boolean' },
      { path: '[0].identity.id', label: 'Identity Number', type: 'string' },
      { path: '[0].nationality.name', label: 'Nationality', type: 'string' },
      { path: '[0].positions', label: 'Positions', type: 'array' },
    ],
    endpointConfig: {
      method: 'GET',
      path: '/managers/{{id}}',
      queryTemplate: { language: '{{language}}' },
    },
    sampleResponse: [
      {
        name: 'السيد عبدالعزيز احمد خالد الثنيان',
        typeId: 1,
        typeName: 'سعودي',
        isLicensed: true,
        identity: { id: '1101552388', typeName: 'هوية وطنية' },
        nationality: { name: 'سعودي' },
        positions: [{ id: 8, name: 'عضو' }],
      },
    ],
  },
];

const WATHIQ_DEFINITION: ProviderDefinition = {
  code: 'wathiq',
  name: 'Wathiq Commercial Registry',
  category: 'government',
  description: 'Saudi Arabia commercial registration verification via wathq.sa API v6.15.0',
  documentationUrl: 'https://developer.wathq.sa/docs',
  credentialSchema: {
    required: ['api_key'],
    properties: {
      api_key: { type: 'password', label: 'API Key', secret: true },
    },
  },
  apiConfig: {
    baseUrl: 'https://api.wathq.sa/commercial-registration',
    auth: {
      type: 'api_key',
      location: 'header',
      keyName: 'apiKey',
    },
    timeout: 30000,
    retry: {
      maxAttempts: 3,
      delayMs: 1000,
      backoffMultiplier: 2,
    },
  },
  checkTypes: WATHIQ_CHECK_TYPES,
};

const WATHIQ_CREDENTIALS = {
  api_key: WATHIQ_API_KEY,
};

// =============================================================================
// TEST SCENARIOS
// Each scenario simulates a "Form Submission" where user provides CR Number
// =============================================================================

const TEST_SCENARIOS: TestScenario[] = [
  // Scenario 1: Basic CR Info Lookup
  {
    name: 'Basic CR Info',
    checkType: 'info',
    input: {
      type: 'business',
      id: TEST_CR_NUMBER,
      language: 'en',
    },
    expectedFields: ['crNationalNumber', 'name'],  // statusName is mapped separately
    rules: [
      {
        id: 'active-check',
        name: 'CR Must Be Active',
        priority: 1,
        conditions: {
          logic: 'OR',
          conditions: [
            { field: 'statusName', operator: 'equals', value: 'Active' },
            { field: 'statusName', operator: 'equals', value: 'نشط' },
            { field: 'statusName', operator: 'equals', value: 'فعال' },
            { field: 'statusId', operator: 'equals', value: '1' },
            { field: 'statusId', operator: 'equals', value: 1 },
          ],
        },
        action: {
          decision: 'continue',
          reason: 'Commercial registration is active',
        },
      },
    ],
  },

  // Scenario 2: Full Details with Capital
  {
    name: 'Full Details (Capital & Parties)',
    checkType: 'fullinfo',
    input: {
      type: 'business',
      id: TEST_CR_NUMBER,
      language: 'en',
    },
    expectedFields: ['crNationalNumber', 'name'],  // statusName is mapped separately
  },

  // Scenario 3: Status Check with Dates
  {
    name: 'Status with Dates',
    checkType: 'status',
    input: {
      type: 'business',
      id: TEST_CR_NUMBER,
      language: 'en',
      includeDates: 'true',
    },
    expectedFields: ['id', 'name'],
  },

  // Scenario 4: Owners/Partners Lookup
  // Note: owners endpoint may return array - field mapping extracts from root
  {
    name: 'Owners/Partners',
    checkType: 'owners',
    input: {
      type: 'business',
      id: TEST_CR_NUMBER,
      language: 'en',
    },
    expectedFields: [],  // Response structure varies - just verify API call succeeds
  },

  // Scenario 5: Managers/Directors Lookup
  {
    name: 'Managers/Directors',
    checkType: 'managers',
    input: {
      type: 'business',
      id: TEST_CR_NUMBER,
      language: 'en',
    },
    expectedFields: [], // Array response - might be empty
  },
];

// =============================================================================
// MAIN EXECUTION
// =============================================================================

async function main(): Promise<void> {
  console.log('\n');
  console.log('╔════════════════════════════════════════════════════════════╗');
  console.log('║  SALIS PLATFORM - PROVIDER LIFECYCLE E2E TEST              ║');
  console.log('║  Pilot: Wathiq Commercial Registry                         ║');
  console.log('╚════════════════════════════════════════════════════════════╝');
  console.log(`\n  Test CR Number: ${TEST_CR_NUMBER}`);
  console.log(`  API Key: ${WATHIQ_API_KEY.substring(0, 8)}...`);
  console.log(`  Tenant ID: ${TEST_TENANT_ID}`);
  console.log(`  Check Types: ${WATHIQ_CHECK_TYPES.length} (info, fullinfo, status, owners, managers)`);
  console.log(`  Scenarios: ${TEST_SCENARIOS.length}`);

  const runner = new ProviderTestRunner('wathiq', TEST_TENANT_ID);

  try {
    await runner.runAll(WATHIQ_DEFINITION, WATHIQ_CREDENTIALS, TEST_SCENARIOS);
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Test failed:', error instanceof Error ? error.message : error);
    process.exit(1);
  } finally {
    await runner.cleanup();
  }
}

main();
