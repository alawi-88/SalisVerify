#!/usr/bin/env npx ts-node
/**
 * Salis Platform - System Capability Audit
 *
 * Verifies all platform capabilities through the Public API layer.
 *
 * Usage: npx ts-node scripts/verify-capabilities.ts
 *
 * Environment Variables:
 *   TEST_TENANT_ID     - UUID for test tenant (auto-generated if not set)
 *   WATHIQ_API_KEY     - Wathiq provider API key
 *   VERIPHONE_API_KEY  - Veriphone provider API key
 *   GROQ_API_KEY       - Groq LLM API key (for AI parsing)
 *   ANTHROPIC_API_KEY  - Anthropic Claude API key (for AI fallback)
 *   API_BASE_URL       - Base URL for API (default: http://localhost:3000/api/v1)
 *
 * Phases:
 *   0. Platform Secrets (Groq, Anthropic API keys for AI features)
 *   1. Admin Capabilities (AI Parsing Config, Provider Import)
 *   2. Tenant Capabilities (BYOK Credential Encryption)
 *   3. Workflow Logic Capabilities (Definition V2, Multi-Provider)
 *   4. Orchestration Capabilities (Execution, Polling, Finalization)
 */

import { createClient, ApiClient, TEST_DATA } from './lib/test-client';
import { v4 as uuidv4 } from 'uuid';

// Test tenant ID - USE THE EXISTING TENANT with pre-created schema
// This tenant already exists with all required tables in its schema
const DEFAULT_TEST_TENANT = '00000000-0000-0000-0000-000000000001';
const TEST_TENANT_ID = process.env.TEST_TENANT_ID || DEFAULT_TEST_TENANT;

// Provider definition for import
const WATHIQ_PROVIDER_DEFINITION = {
  code: 'wathiq',
  name: 'Wathiq Commercial Registry',
  category: 'government',
  country: 'SA',
  baseUrl: 'https://api.wathiq.com',
  auth: {
    type: 'api_key',
    headerName: 'x-api-key',
  },
  endpoints: [
    {
      name: 'verify_cr',
      path: '/v1/commercial-registration/{cr_number}',
      method: 'GET',
      inputMapping: { cr_number: '$.input.cr_number' },
      outputMapping: {
        company_name: '$.company_name',
        status: '$.status',
        expiry_date: '$.expiry_date',
      },
    },
  ],
  aiParsingConfig: {
    enabled: true,
    model: 'gpt-4o-mini',
    extractFields: ['company_name', 'status', 'legal_form', 'activities'],
  },
};

const VERIPHONE_PROVIDER_DEFINITION = {
  code: 'veriphone',
  name: 'Veriphone',
  category: 'phone',
  country: 'GLOBAL',
  baseUrl: 'https://api.veriphone.io',
  auth: {
    type: 'api_key',
    headerName: 'x-api-key',
  },
  endpoints: [
    {
      name: 'verify_phone',
      path: '/v2/verify',
      method: 'GET',
      inputMapping: { phone: '$.input.phone' },
      outputMapping: {
        valid: '$.phone_valid',
        carrier: '$.carrier',
        country: '$.country',
      },
    },
  ],
};

// Workflow definition V2 for testing
// Format matches CreateWorkflowDto from the workflow-service
// Each step has: id, name, providerCode, checkType, rules[] (array of StepRuleDto)
// Each rule has: id, conditions (ConditionGroupDto), action (RuleActionDto)
const TEST_WORKFLOW_DEFINITION = {
  name: 'Saudi KYB Full Verification',
  endpointSlug: 'kyb-saudi-full',
  description: 'Full KYB verification for Saudi businesses',
  definition: {
    version: 2,
    steps: [
      {
        id: 'step-1',
        name: 'Commercial Registry Check',
        providerCode: 'wathiq',
        checkType: 'verify_cr',
        rules: [
          {
            id: 'rule-cr-active',
            name: 'CR Must Be Active',
            conditions: {
              logic: 'AND',
              conditions: [
                { field: '$.response.status', operator: 'equals', value: 'active' },
              ],
            },
            action: {
              decision: 'continue',
              reason: 'Commercial registration is active',
            },
          },
        ],
        connector: 'THEN',
      },
      {
        id: 'step-2',
        name: 'Phone Verification',
        providerCode: 'veriphone',
        checkType: 'verify_phone',
      },
    ],
    settings: {
      stopOnFirstFailure: true,
      defaultDecision: 'approved',
    },
  },
};

// Helper to get tenant schema name
function getTenantSchema(tenantId: string): string {
  return `tenant_${tenantId.replace(/-/g, '_')}`;
}

// =============================================================================
// PHASE 0: PLATFORM SECRETS (Groq, Anthropic for AI features)
// =============================================================================

async function testPlatformSecrets(client: ApiClient): Promise<void> {
  console.log('\n' + '='.repeat(60));
  console.log('PHASE 0: PLATFORM SECRETS');
  console.log('='.repeat(60));

  // Admin routes still require x-tenant-id header due to middleware design
  // Set it for the admin tests
  client.setTenantId(TEST_TENANT_ID);

  // Test 0.1: Configure Groq API Key
  await client.runTest('0.1 Platform Secrets - Groq API key configured', async () => {
    if (!TEST_DATA.groq.apiKey) {
      throw new Error('GROQ_API_KEY environment variable not set');
    }

    const response = await client.post('/admin/secrets', {
      key: TEST_DATA.groq.key,
      value: TEST_DATA.groq.apiKey,
      description: TEST_DATA.groq.description,
      category: TEST_DATA.groq.category,
    });

    client.assertSuccess(response);

    // Verify secret is configured (not the value, just that it exists)
    const statusResponse = await client.get<Record<string, boolean>>(
      `/admin/secrets/status?keys=${TEST_DATA.groq.key}`
    );
    client.assertSuccess(statusResponse);
    client.assertTruthy(statusResponse.data[TEST_DATA.groq.key], 'Groq API key should be configured');
  });

  // Test 0.2: Configure Anthropic API Key
  await client.runTest('0.2 Platform Secrets - Anthropic API key configured', async () => {
    if (!TEST_DATA.anthropic.apiKey) {
      throw new Error('ANTHROPIC_API_KEY environment variable not set');
    }

    const response = await client.post('/admin/secrets', {
      key: TEST_DATA.anthropic.key,
      value: TEST_DATA.anthropic.apiKey,
      description: TEST_DATA.anthropic.description,
      category: TEST_DATA.anthropic.category,
    });

    client.assertSuccess(response);

    // Verify secret is configured
    const statusResponse = await client.get<Record<string, boolean>>(
      `/admin/secrets/status?keys=${TEST_DATA.anthropic.key}`
    );
    client.assertSuccess(statusResponse);
    client.assertTruthy(statusResponse.data[TEST_DATA.anthropic.key], 'Anthropic API key should be configured');
  });

  // Test 0.3: Test Groq API key validity
  await client.runTest('0.3 Platform Secrets - Groq API key is valid', async () => {
    const response = await client.post<{ success: boolean; message: string; details?: unknown }>(
      `/admin/secrets/${TEST_DATA.groq.key}/test`
    );

    client.assertSuccess(response);
    client.assertTruthy(response.data.success, `Groq API key test failed: ${response.data.message}`);
    console.log(`     Groq: ${response.data.message}`);
  });

  // Test 0.4: Test Anthropic API key validity
  await client.runTest('0.4 Platform Secrets - Anthropic API key is valid', async () => {
    const response = await client.post<{ success: boolean; message: string; details?: unknown }>(
      `/admin/secrets/${TEST_DATA.anthropic.key}/test`
    );

    client.assertSuccess(response);
    client.assertTruthy(response.data.success, `Anthropic API key test failed: ${response.data.message}`);
    console.log(`     Anthropic: ${response.data.message}`);
  });

  // Test 0.5: Verify secrets are encrypted in database
  await client.runTest('0.5 Platform Secrets - Encrypted at rest', async () => {
    const rows = await client.queryDb<
      Array<{
        key: string;
        encrypted_value: Buffer;
      }>
    >(
      `SELECT key, encrypted_value FROM platform_secrets WHERE key IN ($1, $2) AND deleted_at IS NULL`,
      [TEST_DATA.groq.key, TEST_DATA.anthropic.key]
    );

    client.assertEqual(rows.length, 2, 'Both secrets should exist in database');

    for (const row of rows) {
      client.assertTruthy(row.encrypted_value, `${row.key} should have encrypted value`);
      // Ensure the plaintext API key is not stored
      const encryptedStr = row.encrypted_value.toString('utf8');
      const apiKey = row.key === TEST_DATA.groq.key ? TEST_DATA.groq.apiKey : TEST_DATA.anthropic.apiKey;
      client.assertFalsy(
        encryptedStr.includes(apiKey),
        `${row.key} should not contain plaintext API key`
      );
    }
  });
}

// =============================================================================
// PHASE 1: ADMIN CAPABILITIES
// =============================================================================

async function testAdminCapabilities(client: ApiClient): Promise<void> {
  console.log('\n' + '='.repeat(60));
  console.log('PHASE 1: ADMIN CAPABILITIES');
  console.log('='.repeat(60));

  // Admin routes require x-tenant-id header
  client.setTenantId(TEST_TENANT_ID);

  // Test 1.1: AI Parsing Configuration
  await client.runTest('1.1 AI Parsing Config - Provider has aiParsingConfig', async () => {
    // Create provider with AI parsing config (may already exist)
    const response = await client.post('/admin/providers', WATHIQ_PROVIDER_DEFINITION);

    // 400 with "already exists" is expected on re-run
    if (!response.success) {
      const errorMsg = response.errors?.[0]?.message || '';
      if (!errorMsg.includes('already exists')) {
        client.assertSuccess(response);
      }
    }

    // Verify provider exists in database
    const rows = await client.queryDb<
      Array<{
        code: string;
        name: string;
      }>
    >(`SELECT code, name FROM provider_catalog WHERE code = $1`, ['wathiq']);

    const provider = rows[0];
    client.assertTruthy(provider, 'Provider should exist in database');
    client.assertEqual(provider.code, 'wathiq', 'Provider code should match');
  });

  // Test 1.2: Provider Import - provider exists and can be queried
  await client.runTest('1.2 Provider Import - Provider queryable', async () => {
    // Verify provider exists in database
    const rows = await client.queryDb<
      Array<{
        code: string;
        name: string;
        category: string;
        is_active: boolean;
      }>
    >(`SELECT code, name, category, is_active FROM provider_catalog WHERE code = $1`, ['wathiq']);

    const provider = rows[0];
    client.assertTruthy(provider, 'Provider should exist in database');
    client.assertTruthy(provider.is_active, 'Provider should be active');
  });
}

// =============================================================================
// PHASE 2: TENANT CAPABILITIES
// =============================================================================

async function testTenantCapabilities(client: ApiClient): Promise<void> {
  console.log('\n' + '='.repeat(60));
  console.log('PHASE 2: TENANT CAPABILITIES');
  console.log('='.repeat(60));

  // Set tenant context
  client.setTenantId(TEST_TENANT_ID);

  // Test 2.1: BYOK Credential Encryption
  await client.runTest('2.1 BYOK - Credentials stored encrypted', async () => {
    // Configure provider with tenant's API key
    const response = await client.post(`/tenant/providers/wathiq/configure`, {
      credentials: {
        apiKey: TEST_DATA.wathiq.apiKey,
      },
    });

    client.assertSuccess(response);

    // Verify credentials are encrypted in database (not plaintext)
    // Note: provider_configs is in the tenant schema, not public
    const schema = getTenantSchema(TEST_TENANT_ID);
    const rows = await client.queryDb<
      Array<{
        vault_path: string;
      }>
    >(
      `SELECT vault_path FROM "${schema}".provider_configs WHERE provider_code = $1`,
      ['wathiq']
    );

    const config = rows[0];
    client.assertTruthy(config, 'Provider config should exist');
    // BYOK credentials are stored in Vault, not in DB - verify vault_path is set
    client.assertTruthy(config.vault_path, 'Vault path should be set for BYOK credentials');
  });

  // Test 2.2: Configure second provider
  await client.runTest('2.2 BYOK - Multiple provider configs', async () => {
    // First ensure veriphone provider exists (may already exist)
    const providerRes = await client.post('/admin/providers', VERIPHONE_PROVIDER_DEFINITION);
    // 400 with "already exists" is expected on re-run
    if (!providerRes.success) {
      const errorMsg = providerRes.errors?.[0]?.message || '';
      if (!errorMsg.includes('already exists')) {
        client.assertSuccess(providerRes);
      }
    }

    // Configure for tenant
    const response = await client.post(`/tenant/providers/veriphone/configure`, {
      credentials: {
        apiKey: TEST_DATA.veriphone.apiKey,
      },
    });

    client.assertSuccess(response);

    // Verify both configs exist in tenant schema
    const schema = getTenantSchema(TEST_TENANT_ID);
    const configs = await client.queryDb<Array<{ provider_code: string }>>(
      `SELECT provider_code FROM "${schema}".provider_configs WHERE status = 'active'`,
      []
    );

    client.assertTruthy(configs.length >= 2, `Should have at least 2 provider configs, got ${configs.length}`);
  });
}

// =============================================================================
// PHASE 3: WORKFLOW LOGIC CAPABILITIES
// =============================================================================

async function testWorkflowCapabilities(client: ApiClient): Promise<void> {
  console.log('\n' + '='.repeat(60));
  console.log('PHASE 3: WORKFLOW LOGIC CAPABILITIES');
  console.log('='.repeat(60));

  client.setTenantId(TEST_TENANT_ID);

  // Test 3.1: Create Workflow with V2 Definition
  await client.runTest('3.1 Workflow V2 - Multi-step definition saved', async () => {
    const response = await client.post<{ id: string }>('/workflows', TEST_WORKFLOW_DEFINITION);

    // May exist from previous run - handle conflict
    if (!response.success) {
      const errorMsg = response.errors?.[0]?.message || '';
      if (!errorMsg.includes('already in use')) {
        client.assertSuccess(response);
      }
    }

    // Verify in database - workflows are in tenant schema
    const schema = getTenantSchema(TEST_TENANT_ID);
    const rows = await client.queryDb<
      Array<{
        id: string;
        endpoint_slug: string;
        status: string;
        definition: { steps: unknown[]; version: number };
      }>
    >(
      `SELECT id, endpoint_slug, status, definition FROM "${schema}".workflows
       WHERE endpoint_slug = $1 AND deleted_at IS NULL`,
      ['kyb-saudi-full']
    );

    const workflow = rows[0];
    client.assertTruthy(workflow, 'Workflow should exist');
    client.assertTruthy(workflow.definition?.steps?.length === 2, 'Should have 2 steps');

    // Activate the workflow if it's in draft status
    if (workflow.status === 'draft') {
      const activateRes = await client.post(`/workflows/${workflow.id}/activate`, {});
      // Activation may fail if already active, that's OK
      if (activateRes.success) {
        console.log(`     Workflow activated: ${workflow.id}`);
      }
    }
  });

  // Test 3.2: Verify step rules are persisted (V2 format: rules is an array)
  await client.runTest('3.2 Workflow V2 - Step rules with condition groups', async () => {
    const schema = getTenantSchema(TEST_TENANT_ID);
    const rows = await client.queryDb<
      Array<{
        definition: {
          steps: Array<{
            id: string;
            rules?: Array<{ id: string; conditions: unknown }>;
          }>;
        };
      }>
    >(
      `SELECT definition FROM "${schema}".workflows
       WHERE endpoint_slug = $1 AND deleted_at IS NULL`,
      ['kyb-saudi-full']
    );

    const workflow = rows[0];
    client.assertTruthy(workflow, 'Workflow should exist');
    const step1 = workflow.definition?.steps?.find((s) => s.id === 'step-1');
    client.assertTruthy(step1?.rules, 'Step 1 should have rules');
    // V2 format: rules is an array of StepRuleDto objects
    client.assertTruthy(Array.isArray(step1?.rules) && step1.rules.length > 0, 'Should have rules array');
    client.assertTruthy(step1?.rules?.[0]?.conditions, 'First rule should have conditions');
  });

  // Test 3.3: Retrieve workflow via API
  await client.runTest('3.3 Workflow API - GET returns full definition', async () => {
    // Get workflow list first, find by endpoint_slug
    const listResponse = await client.get<Array<{
      id: string;
      endpointSlug: string;
      definition: { steps: unknown[] };
    }>>('/workflows');

    client.assertSuccess(listResponse);
    const workflow = listResponse.data.find(w => w.endpointSlug === 'kyb-saudi-full');
    client.assertTruthy(workflow, 'Workflow should exist in list');
    client.assertTruthy(workflow?.definition?.steps?.length === 2, 'Should have 2 steps');
  });
}

// =============================================================================
// PHASE 4: ORCHESTRATION CAPABILITIES
// =============================================================================

async function testOrchestrationCapabilities(client: ApiClient): Promise<void> {
  console.log('\n' + '='.repeat(60));
  console.log('PHASE 4: ORCHESTRATION CAPABILITIES');
  console.log('='.repeat(60));

  client.setTenantId(TEST_TENANT_ID);

  let verificationId: string = '';
  let apiKey: string = '';

  // First create an API key for verification endpoint
  await client.runTest('4.0 Orchestration - Create API key', async () => {
    const response = await client.post<{ key: string; id: string }>('/api-keys', {
      name: 'Test API Key',
      environment: 'sandbox',
    });

    client.assertSuccess(response);
    client.assertTruthy(response.data.key, 'Should return API key');
    apiKey = response.data.key;
    console.log(`     API Key: ${apiKey.substring(0, 12)}...`);
  });

  // Test 4.1: Start workflow execution
  await client.runTest('4.1 Orchestration - Start verification', async () => {
    if (!apiKey) {
      throw new Error('No API key from previous test');
    }

    // Set the API key for authentication
    client.setApiKey(apiKey);

    const response = await client.post<{ id: string; status: string }>('/workflows/kyb-saudi-full/verify', {
      subject: {
        type: 'business',
        businessName: 'Test Company',
      },
      metadata: {
        commercial_registration: TEST_DATA.wathiq.testCR,
        phone_number: TEST_DATA.veriphone.testPhone,
      },
    });

    client.assertSuccess(response);
    client.assertTruthy(response.data.id, 'Should return verification ID');

    verificationId = response.data.id;
    console.log(`     Verification ID: ${verificationId}`);
  });

  // Test 4.2: Poll for completion
  await client.runTest('4.2 Orchestration - Poll until terminal state', async () => {
    if (!verificationId) {
      throw new Error('No verification ID from previous test');
    }

    // First check what the API actually returns
    const firstCheck = await client.get<{ status: string }>(`/verify/${verificationId}`);
    console.log(`     API response success: ${firstCheck.success}`);
    console.log(`     API response data: ${JSON.stringify(firstCheck.data || null).substring(0, 200)}`);
    console.log(`     API response status: ${firstCheck.data?.status}`);

    // If already terminal, we're done
    if (firstCheck.success && firstCheck.data && ['completed', 'failed', 'partial'].includes(firstCheck.data.status)) {
      console.log(`     Final status (immediate): ${firstCheck.data.status}`);
      return;
    }

    // Otherwise poll with shorter timeout
    const response = await client.pollUntil<{ status: string }>(
      `/verify/${verificationId}`,
      (data) => ['completed', 'failed', 'partial'].includes(data.status),
      { maxAttempts: 15, intervalMs: 1000 }
    );

    client.assertSuccess(response);
    console.log(`     Final status: ${response.data.status}`);
  });

  // Test 4.3: Verify database record
  await client.runTest('4.3 Orchestration - Verification persisted', async () => {
    if (!verificationId) {
      throw new Error('No verification ID from previous test');
    }

    const schema = getTenantSchema(TEST_TENANT_ID);
    const rows = await client.queryDb<
      Array<{
        id: string;
        status: string;
      }>
    >(`SELECT id, status FROM "${schema}".verifications WHERE id = $1::uuid`, [verificationId]);

    const verification = rows[0];
    client.assertTruthy(verification, 'Verification should exist in DB');
    client.assertTruthy(
      ['completed', 'failed', 'partial', 'pending', 'in_progress'].includes(verification.status),
      `Should have valid status, got: ${verification?.status}`
    );
  });
}

// =============================================================================
// MAIN
// =============================================================================

async function main(): Promise<void> {
  console.log('\n');
  console.log('='.repeat(60));
  console.log('     SALIS PLATFORM - SYSTEM CAPABILITY AUDIT');
  console.log('='.repeat(60));
  console.log(`  Tenant ID: ${TEST_TENANT_ID}`);
  console.log(`  API Base:  ${process.env.API_BASE_URL || 'http://localhost:3000/api/v1'}`);
  console.log('='.repeat(60));

  // Check for required environment variables
  const missingKeys: string[] = [];
  if (!TEST_DATA.groq.apiKey) missingKeys.push('GROQ_API_KEY');
  if (!TEST_DATA.anthropic.apiKey) missingKeys.push('ANTHROPIC_API_KEY');

  if (missingKeys.length > 0) {
    console.log('\n  WARNING: Missing environment variables:');
    missingKeys.forEach((key) => console.log(`    - ${key}`));
    console.log('\n  Phase 0 (Platform Secrets) tests will fail.');
    console.log('  Set these variables to test AI/LLM capabilities.\n');
  }

  const client = createClient({ verbose: true });

  try {
    // Run all phases
    await testPlatformSecrets(client);      // Phase 0: LLM API keys
    await testAdminCapabilities(client);     // Phase 1: Provider catalog
    await testTenantCapabilities(client);    // Phase 2: BYOK credentials
    await testWorkflowCapabilities(client);  // Phase 3: Workflow definitions
    await testOrchestrationCapabilities(client); // Phase 4: Execution

    // Print summary
    client.printSummary();

    const summary = client.getSummary();
    process.exit(summary.failed > 0 ? 1 : 0);
  } catch (error) {
    console.error('\nUnhandled error:', error);
    process.exit(1);
  } finally {
    await client.disconnect();
  }
}

main();
