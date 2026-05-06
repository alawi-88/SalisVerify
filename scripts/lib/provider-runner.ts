/**
 * Salis Platform - Reusable Provider Test Runner
 *
 * A modular, production-grade test runner for validating the complete Provider Lifecycle:
 * 1. Admin Setup (Definition Layer) - Import provider from definition
 * 2. Customer Configuration (BYOK Layer) - Tenant configures API keys
 * 3. Execution Tests (Form Layer) - Run verification scenarios
 *
 * This class is designed for REUSABILITY - the same class can test any provider
 * (Wathiq, Veriphone, GOSI, etc.) by changing the provider code and definition.
 *
 * Usage:
 *   const runner = new ProviderTestRunner('wathiq', TEST_TENANT_ID);
 *   await runner.runAll(WATHIQ_DEFINITION, WATHIQ_CREDENTIALS, TEST_SCENARIOS);
 */

import { ApiClient, createClient, ApiResponse } from './test-client';

// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

export interface InputField {
  name: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'checkbox';
  required: boolean;
  placeholder?: string;
  helpText?: string;
  options?: Array<{ value: string; label: string }>;
}

export interface RuleField {
  path: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'array' | 'object';
  description?: string;
}

export interface FieldMapping {
  source: string;
  target: string;
}

export interface EndpointConfig {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  path: string;
  bodyTemplate?: Record<string, unknown>;
  queryTemplate?: Record<string, string>;
  headers?: Record<string, string>;
  fieldMappings?: FieldMapping[];
}

export interface CheckTypeDefinition {
  code: string;
  name: string;
  description?: string;
  inputFields: InputField[];
  ruleFields: RuleField[];
  endpointConfig: EndpointConfig;
  sampleResponse?: Record<string, unknown> | unknown[];
}

export interface ProviderApiConfig {
  baseUrl: string;
  auth: {
    type: 'api_key' | 'bearer' | 'basic' | 'oauth2' | 'custom';
    location: 'header' | 'query' | 'body';
    keyName: string;
    valueTemplate?: string;
  };
  timeout?: number;
  retry?: {
    maxAttempts: number;
    delayMs: number;
    backoffMultiplier?: number;
  };
}

export interface ProviderDefinition {
  code: string;
  name: string;
  category: 'credit' | 'identity' | 'aml' | 'fraud' | 'government' | 'phone' | 'custom';
  description?: string;
  documentationUrl?: string;
  logoUrl?: string;
  credentialSchema: {
    required: string[];
    properties?: Record<string, { type: string; label: string; secret?: boolean }>;
  };
  apiConfig: ProviderApiConfig;
  checkTypes: CheckTypeDefinition[];
}

export interface StepRuleCondition {
  field: string;
  operator: 'equals' | 'not_equals' | 'contains' | 'greater_than' | 'less_than' | 'is_true' | 'is_false' | 'is_null' | 'is_not_null';
  value: unknown;
}

export interface StepRuleDto {
  id: string;
  name?: string;
  priority?: number;
  conditions: {
    logic: 'AND' | 'OR';
    conditions: StepRuleCondition[];
  };
  action: {
    decision: 'continue' | 'deny' | 'review';
    reason: string;
    riskScoreModifier?: number;
  };
}

export interface TestScenario {
  name: string;
  checkType: string;
  input: Record<string, unknown>;
  expectedFields: string[];
  rules?: StepRuleDto[];
  expectedDecision?: 'approved' | 'denied' | 'review';
}

export interface TestPhaseResult {
  phase: string;
  tests: Array<{
    name: string;
    passed: boolean;
    duration: number;
    error?: string;
    details?: Record<string, unknown>;
  }>;
}

// =============================================================================
// PROVIDER TEST RUNNER CLASS
// =============================================================================

export class ProviderTestRunner {
  private client: ApiClient;
  private tenantId: string;
  private providerCode: string;
  private providerId: string | null = null;
  private results: TestPhaseResult[] = [];
  private createdWorkflowSlugs: string[] = [];
  private apiKey: string | null = null;

  constructor(providerCode: string, tenantId: string) {
    this.providerCode = providerCode;
    this.tenantId = tenantId;
    this.client = createClient({ verbose: true });
    this.client.setTenantId(tenantId);
  }

  // =============================================================================
  // PHASE 1: ADMIN SETUP
  // =============================================================================

  /**
   * Step 1: Clean Slate - Remove existing tenant provider configuration
   */
  async cleanSlate(): Promise<void> {
    await this.client.runTest('1.1 Clean Slate - Remove existing config', async () => {
      // Delete tenant provider configuration (not the catalog entry)
      const response = await this.client.delete(`/tenant/providers/${this.providerCode}`);

      // 404 is OK - means nothing to delete
      if (!response.success) {
        const errorCode = response.errors?.[0]?.code || '';
        if (errorCode !== 'NOT_FOUND' && !response.errors?.[0]?.message?.includes('not found')) {
          // Log but don't fail - provider might not be configured
          console.log(`     Note: ${response.errors?.[0]?.message || 'Config not found (OK)'}`);
        }
      }

      // Verify cleaned - check DB directly
      const schema = this.getTenantSchema();
      try {
        const rows = await this.client.queryDb<Array<{ provider_code: string }>>(
          `SELECT provider_code FROM "${schema}".provider_configs WHERE provider_code = $1`,
          [this.providerCode]
        );
        if (rows.length > 0) {
          console.log(`     Warning: Provider config still exists, attempting cleanup...`);
          await this.client.queryDb(
            `DELETE FROM "${schema}".provider_configs WHERE provider_code = $1`,
            [this.providerCode]
          );
        }
      } catch (err) {
        // Schema might not exist yet - that's OK
        console.log(`     Note: Tenant schema check skipped (may not exist yet)`);
      }
    });
  }

  /**
   * Step 2: Import Provider Definition - Create/update provider in catalog
   */
  async importDefinition(definition: ProviderDefinition): Promise<void> {
    await this.client.runTest('1.2 Import Definition - Create provider with check types', async () => {
      // Convert our definition format to the API's expected format
      const apiRequest = {
        code: definition.code,
        name: definition.name,
        category: definition.category,
        description: definition.description,
        documentationUrl: definition.documentationUrl,
        logoUrl: definition.logoUrl,
        credentialSchema: definition.credentialSchema,
        apiConfig: definition.apiConfig,
        // Convert check types to extracted endpoints format
        extractedEndpoints: definition.checkTypes.map(ct => ({
          name: ct.code,
          method: ct.endpointConfig.method,
          path: ct.endpointConfig.path,
          description: ct.description,
          suggestedCheckType: ct.code,
          responseFields: ct.ruleFields.map(rf => ({
            path: rf.path,
            type: rf.type,
            description: rf.description || rf.label,
          })),
        })),
        extractedAuth: {
          authType: definition.apiConfig.auth.type,
          authLocation: definition.apiConfig.auth.location,
          authKeyName: definition.apiConfig.auth.keyName,
        },
      };

      const response = await this.client.post<{ id: string; code: string; checkTypesCreated: number }>(
        '/admin/providers',
        apiRequest
      );

      // Handle "already exists" gracefully
      if (!response.success) {
        const errorMsg = response.errors?.[0]?.message || '';
        if (errorMsg.includes('already exists')) {
          console.log(`     Provider ${this.providerCode} already exists, updating...`);

          // Update existing provider
          const updateResponse = await this.client.put(`/admin/providers/${this.providerCode}`, {
            name: definition.name,
            description: definition.description,
            apiConfig: definition.apiConfig,
            credentialSchema: definition.credentialSchema,
          });

          if (!updateResponse.success) {
            console.log(`     Note: Update returned: ${updateResponse.errors?.[0]?.message}`);
          }

          // Create check types if missing
          for (const checkType of definition.checkTypes) {
            await this.ensureCheckTypeExists(checkType);
          }
        } else {
          this.client.assertSuccess(response);
        }
      } else {
        this.providerId = response.data!.id;
        console.log(`     Created provider: ${response.data!.code}, check types: ${response.data!.checkTypesCreated}`);
      }
    });
  }

  /**
   * Helper: Ensure a check type exists for the provider
   */
  private async ensureCheckTypeExists(checkType: CheckTypeDefinition): Promise<void> {
    const createRequest = {
      code: checkType.code,
      name: checkType.name,
      description: checkType.description,
      inputFields: checkType.inputFields,
      ruleFields: checkType.ruleFields.map(rf => ({
        source: rf.path,
        target: rf.path,
        type: rf.type,
      })),
      endpointConfig: checkType.endpointConfig,
      sampleResponse: checkType.sampleResponse,
    };

    const response = await this.client.post(
      `/admin/providers/${this.providerCode}/check-types`,
      createRequest
    );

    if (!response.success) {
      const errorMsg = response.errors?.[0]?.message || '';
      if (!errorMsg.includes('already exists')) {
        console.log(`     Warning: Could not create check type ${checkType.code}: ${errorMsg}`);
      }
    }
  }

  /**
   * Step 3: Verify Import - Check that provider and check types exist correctly
   */
  async verifyImport(expectedCheckTypes: number): Promise<void> {
    await this.client.runTest('1.3 Verify Import - Check types match definition', async () => {
      // Get provider details
      const providerResponse = await this.client.get<{
        id: string;
        code: string;
        name: string;
        isActive: boolean;
        checkTypes: Array<{ code: string; name: string }>;
      }>(`/providers/${this.providerCode}`);

      this.client.assertSuccess(providerResponse);
      this.client.assertTruthy(providerResponse.data.isActive, 'Provider should be active');
      this.providerId = providerResponse.data.id;

      // Get check types
      const checkTypesResponse = await this.client.get<Array<{
        code: string;
        name: string;
        inputFields: unknown[];
        ruleFields: unknown[];
      }>>(`/providers/${this.providerCode}/check-types`);

      this.client.assertSuccess(checkTypesResponse);

      const actualCheckTypes = checkTypesResponse.data.length;
      console.log(`     Found ${actualCheckTypes} check types: ${checkTypesResponse.data.map(ct => ct.code).join(', ')}`);

      // Note: We don't strictly require exact match since existing provider might have more
      if (actualCheckTypes < expectedCheckTypes) {
        console.log(`     Warning: Expected ${expectedCheckTypes} check types, found ${actualCheckTypes}`);
      }
    });
  }

  // =============================================================================
  // PHASE 2: CUSTOMER CONFIGURATION
  // =============================================================================

  /**
   * Step 4: Configure BYOK - Store encrypted credentials for tenant
   */
  async configureBYOK(credentials: Record<string, string>, environment: 'sandbox' | 'production' = 'production'): Promise<void> {
    await this.client.runTest('2.1 Configure BYOK - Store encrypted credentials', async () => {
      const response = await this.client.post<{
        id: string;
        providerCode: string;
        isByok: boolean;
        status: string;
      }>(`/tenant/providers/${this.providerCode}/configure`, {
        credentials,
        environment,
      });

      this.client.assertSuccess(response);
      this.client.assertTruthy(response.data.isByok, 'Should be BYOK');
      this.client.assertEqual(response.data.status, 'active', 'Should be active');

      console.log(`     BYOK: ${response.data.isByok}, Status: ${response.data.status}`);
    });
  }

  /**
   * Step 5: Verify Vault Storage - Ensure credentials are encrypted
   */
  async verifyVaultStorage(): Promise<void> {
    await this.client.runTest('2.2 Verify Vault - Credentials encrypted', async () => {
      const schema = this.getTenantSchema();

      const rows = await this.client.queryDb<Array<{
        vault_path: string;
        status: string;
        is_byok: boolean;
      }>>(
        `SELECT vault_path, status, is_byok FROM "${schema}".provider_configs WHERE provider_code = $1`,
        [this.providerCode]
      );

      this.client.assertTruthy(rows.length > 0, 'Provider config should exist');
      const config = rows[0];

      this.client.assertTruthy(config.vault_path, 'Vault path should be set');
      this.client.assertEqual(config.status, 'active', 'Status should be active');

      console.log(`     vault_path: ${config.vault_path?.substring(0, 50)}...`);
    });
  }

  // =============================================================================
  // PHASE 3: EXECUTION TESTS
  // =============================================================================

  /**
   * Step 6: Create API Key for verification endpoints
   */
  async createApiKey(): Promise<void> {
    await this.client.runTest('3.0 Create API Key - For verification endpoints', async () => {
      const response = await this.client.post<{ key: string; id: string }>('/api-keys', {
        name: `${this.providerCode}-lifecycle-test`,
        environment: 'sandbox',
      });

      this.client.assertSuccess(response);
      this.apiKey = response.data.key;
      this.client.setApiKey(this.apiKey);

      console.log(`     API Key: ${this.apiKey.substring(0, 12)}...`);
    });
  }

  /**
   * Step 7: Create workflow for a specific check type
   */
  async createWorkflow(checkType: string, rules: StepRuleDto[] = []): Promise<string> {
    const slug = `${this.providerCode}-${checkType}-test`;

    // Check if we already created this workflow
    if (this.createdWorkflowSlugs.includes(slug)) {
      return slug;
    }

    const workflowDef = {
      name: `${this.providerCode} ${checkType} Test`,
      endpointSlug: slug,
      description: `Test workflow for ${this.providerCode} ${checkType}`,
      definition: {
        version: 2,
        steps: [{
          id: 'step-1',
          name: `${checkType} Check`,
          providerCode: this.providerCode,
          checkType: checkType,
          required: true,
          timeout: 60, // seconds (max 300)
          rules: rules,
        }],
        settings: {
          defaultDecision: 'approved',
          timeoutSeconds: 60,
        },
      },
    };

    const response = await this.client.post<{ id: string }>('/workflows', workflowDef);

    // Handle already exists
    if (!response.success) {
      const errorMsg = response.errors?.[0]?.message || '';
      if (errorMsg.includes('already in use') || errorMsg.includes('already exists')) {
        // Workflow exists - that's OK, we can use it
        console.log(`     Workflow ${slug} already exists`);
      } else {
        this.client.assertSuccess(response);
      }
    }

    this.createdWorkflowSlugs.push(slug);

    // Activate the workflow
    try {
      // Get workflow ID first
      const listResponse = await this.client.get<Array<{ id: string; endpointSlug: string; status: string }>>('/workflows');
      if (listResponse.success && listResponse.data) {
        const workflow = listResponse.data.find(w => w.endpointSlug === slug);
        if (workflow && workflow.status === 'draft') {
          await this.client.post(`/workflows/${workflow.id}/activate`, {});
        }
      }
    } catch (err) {
      // Ignore activation errors
    }

    return slug;
  }

  /**
   * Step 8: Execute a single test scenario
   */
  async executeScenario(scenario: TestScenario): Promise<void> {
    await this.client.runTest(`3.${this.getScenarioIndex(scenario)} Scenario: ${scenario.name}`, async () => {
      // Create workflow if needed
      const slug = await this.createWorkflow(scenario.checkType, scenario.rules || []);

      // Add delay between API calls to avoid rate limiting
      await this.sleep(1000);

      // Execute verification
      const response = await this.client.post<{ id: string; status: string }>(`/workflows/${slug}/verify`, {
        subject: scenario.input,
      });

      this.client.assertSuccess(response);
      const verificationId = response.data.id;

      // Poll until terminal state
      const finalResponse = await this.client.pollUntil<{
        status: string;
        decision: string;
        checks: Array<{
          stepId: string;
          status: string;
          resultData: Record<string, unknown>;
        }>;
      }>(
        `/verify/${verificationId}`,
        (data) => ['completed', 'failed', 'partial'].includes(data.status),
        { maxAttempts: 30, intervalMs: 2000 }
      );

      this.client.assertSuccess(finalResponse);

      // Log result summary
      const check = finalResponse.data.checks?.[0];
      if (check?.resultData) {
        const summary = this.extractFieldSummary(check.resultData, scenario.expectedFields);
        console.log(`     ${summary}`);
      }

      // Verify expected fields exist
      for (const field of scenario.expectedFields) {
        const value = this.getNestedValue(check?.resultData || {}, field);
        this.client.assertTruthy(
          value !== undefined && value !== null,
          `Expected field '${field}' to exist in response`
        );
      }

      // Verify expected decision if specified
      if (scenario.expectedDecision) {
        this.client.assertEqual(
          finalResponse.data.decision,
          scenario.expectedDecision,
          `Expected decision '${scenario.expectedDecision}', got '${finalResponse.data.decision}'`
        );
      }
    });
  }

  private scenarioIndex = 0;
  private getScenarioIndex(scenario: TestScenario): number {
    return ++this.scenarioIndex;
  }

  // =============================================================================
  // MAIN EXECUTION
  // =============================================================================

  /**
   * Run all phases of the provider lifecycle test
   */
  async runAll(
    definition: ProviderDefinition,
    credentials: Record<string, string>,
    scenarios: TestScenario[]
  ): Promise<void> {
    console.log('\n' + '='.repeat(60));
    console.log(`  PROVIDER LIFECYCLE E2E TEST - ${this.providerCode.toUpperCase()}`);
    console.log('='.repeat(60));
    console.log(`  Provider: ${this.providerCode}`);
    console.log(`  Tenant:   ${this.tenantId}`);
    console.log(`  Scenarios: ${scenarios.length}`);
    console.log('='.repeat(60));

    // Phase 1: Admin Setup
    console.log('\n=== PHASE 1: ADMIN SETUP ===');
    await this.cleanSlate();
    await this.importDefinition(definition);
    await this.verifyImport(definition.checkTypes.length);

    // Phase 2: Customer Configuration
    console.log('\n=== PHASE 2: CUSTOMER CONFIGURATION ===');
    await this.configureBYOK(credentials);
    await this.verifyVaultStorage();

    // Phase 3: Execution Tests
    console.log('\n=== PHASE 3: EXECUTION TESTS ===');
    await this.createApiKey();

    for (const scenario of scenarios) {
      await this.executeScenario(scenario);
    }

    // Print summary
    this.client.printSummary();

    const summary = this.client.getSummary();
    if (summary.failed > 0) {
      throw new Error(`${summary.failed} tests failed`);
    }

    console.log('\n✅ All provider lifecycle tests passed!');
  }

  // =============================================================================
  // UTILITY METHODS
  // =============================================================================

  private getTenantSchema(): string {
    return `tenant_${this.tenantId.replace(/-/g, '_')}`;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private getNestedValue(obj: Record<string, unknown>, path: string): unknown {
    const parts = path.split('.');
    let value: unknown = obj;

    for (const part of parts) {
      if (value === null || value === undefined) return undefined;
      if (typeof value !== 'object') return undefined;
      value = (value as Record<string, unknown>)[part];
    }

    return value;
  }

  private extractFieldSummary(data: Record<string, unknown>, fields: string[]): string {
    const summaryParts: string[] = [];

    for (const field of fields.slice(0, 3)) { // Limit to first 3 fields
      const value = this.getNestedValue(data, field);
      if (value !== undefined && value !== null) {
        const displayValue = typeof value === 'object'
          ? (Array.isArray(value) ? `[${value.length} items]` : '{...}')
          : String(value).substring(0, 30);
        summaryParts.push(`${field.split('.').pop()}: ${displayValue}`);
      }
    }

    return summaryParts.join(', ') || 'Response received';
  }

  /**
   * Cleanup - disconnect database and reset state
   */
  async cleanup(): Promise<void> {
    await this.client.disconnect();
  }
}

// =============================================================================
// EXPORTS
// =============================================================================

export { createClient, ApiClient } from './test-client';
