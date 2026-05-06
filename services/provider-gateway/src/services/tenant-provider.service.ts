import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { prisma } from '@salis/database';
import { VaultCredentialService } from './vault-credential.service';
import { AdapterFactory } from '../adapters/adapter-factory';
import { v4 as uuidv4 } from 'uuid';

export interface TenantProviderConfig {
  id: string;
  providerCode: string;
  name: string;
  environment: 'sandbox' | 'production';
  isByok: boolean;
  status: 'active' | 'inactive' | 'error';
  healthStatus?: 'healthy' | 'unhealthy' | 'unknown';
  lastHealthCheck?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConfigureProviderRequest {
  providerCode: string;
  name?: string;
  environment?: 'sandbox' | 'production';
  credentials: Record<string, string>;
}

export interface TestConnectionResult {
  success: boolean;
  message: string;
  latencyMs?: number;
  details?: {
    environment?: string;
    credentialKeys?: string[];
    providerResponse?: string;
    healthStatus?: string;
    lastChecked?: string;
  };
  validationErrors?: string[];
}

@Injectable()
export class TenantProviderService {
  private readonly logger = new Logger(TenantProviderService.name);

  constructor(
    private readonly vaultService: VaultCredentialService,
    private readonly adapterFactory: AdapterFactory,
  ) {}

  /**
   * List all provider configurations for a tenant
   */
  async listConfigs(tenantId: string): Promise<TenantProviderConfig[]> {
    const schemaName = this.getTenantSchema(tenantId);

    const configs = await prisma.$queryRawUnsafe<any[]>(`
      SELECT
        id,
        provider_code as "providerCode",
        name,
        environment,
        is_byok as "isByok",
        status,
        health_status as "healthStatus",
        last_health_check as "lastHealthCheck",
        created_at as "createdAt",
        updated_at as "updatedAt"
      FROM "${schemaName}".provider_configs
      ORDER BY created_at DESC
    `);

    return configs.map(this.mapToConfig);
  }

  /**
   * Get a specific provider configuration
   */
  async getConfig(tenantId: string, providerCode: string): Promise<TenantProviderConfig | null> {
    const schemaName = this.getTenantSchema(tenantId);

    const configs = await prisma.$queryRawUnsafe<any[]>(`
      SELECT
        id,
        provider_code as "providerCode",
        name,
        environment,
        is_byok as "isByok",
        status,
        health_status as "healthStatus",
        last_health_check as "lastHealthCheck",
        created_at as "createdAt",
        updated_at as "updatedAt"
      FROM "${schemaName}".provider_configs
      WHERE provider_code = $1
    `, providerCode);

    return configs.length > 0 ? this.mapToConfig(configs[0]) : null;
  }

  /**
   * Configure a provider with BYOK credentials
   */
  async configureProvider(tenantId: string, request: ConfigureProviderRequest): Promise<TenantProviderConfig> {
    const schemaName = this.getTenantSchema(tenantId);

    // Validate provider exists in catalog
    const providerExists = await this.validateProviderExists(request.providerCode);
    if (!providerExists) {
      throw new BadRequestException(`Provider '${request.providerCode}' not found in catalog`);
    }

    // Check if config already exists
    const existing = await this.getConfig(tenantId, request.providerCode);
    const configId = existing?.id || uuidv4();
    const vaultPath = `tenants/${tenantId}/providers/${configId}`;

    // Store credentials in Vault
    await this.vaultService.storeCredentials(tenantId, configId, request.credentials);

    if (existing) {
      // Update existing config
      await prisma.$executeRawUnsafe(`
        UPDATE "${schemaName}".provider_configs
        SET
          name = $1,
          environment = $2,
          vault_path = $3,
          status = 'active',
          updated_at = NOW()
        WHERE provider_code = $4
      `,
        request.name || existing.name,
        request.environment || existing.environment,
        vaultPath,
        request.providerCode
      );
    } else {
      // Create new config
      await prisma.$executeRawUnsafe(`
        INSERT INTO "${schemaName}".provider_configs (
          id, provider_code, name, environment, is_byok, vault_path, status, created_at, updated_at
        ) VALUES (
          $1::uuid, $2, $3, $4, true, $5, 'active', NOW(), NOW()
        )
      `,
        configId,
        request.providerCode,
        request.name || request.providerCode,
        request.environment || 'sandbox',
        vaultPath
      );
    }

    this.logger.log(`Configured provider ${request.providerCode} for tenant ${tenantId}`);

    return this.getConfig(tenantId, request.providerCode) as Promise<TenantProviderConfig>;
  }

  /**
   * Validate credentials before saving (format check only, no API call)
   */
  async validateCredentials(providerCode: string, credentials: Record<string, string>): Promise<{ valid: boolean; errors: string[] }> {
    const errors: string[] = [];

    try {
      const adapter = await this.adapterFactory.getAdapter(providerCode);
      const isValid = await adapter.validateCredentials(credentials);

      if (!isValid) {
        // Get required fields to provide helpful error message
        const providerFields = await this.getProviderCredentialFields(providerCode);
        const requiredFields = providerFields.filter(f => f.required !== false);

        for (const field of requiredFields) {
          if (!credentials[field.key] || credentials[field.key].trim() === '') {
            errors.push(`${field.label} is required`);
          }
        }

        if (errors.length === 0) {
          errors.push('Invalid credential format');
        }
      }

      return { valid: isValid && errors.length === 0, errors };
    } catch (error: any) {
      return { valid: false, errors: [`Validation error: ${error.message}`] };
    }
  }

  /**
   * Test connection to a provider with stored credentials
   * This performs an actual API call to verify credentials work
   */
  async testConnection(tenantId: string, providerCode: string): Promise<TestConnectionResult> {
    const config = await this.getConfig(tenantId, providerCode);
    if (!config) {
      return {
        success: false,
        message: `Provider '${providerCode}' is not configured. Please add your credentials first.`,
      };
    }

    const startTime = Date.now();

    try {
      // Get adapter
      const adapter = await this.adapterFactory.getAdapter(providerCode);

      // Get credentials from Vault
      const credentials = await this.vaultService.getCredentials(tenantId, config.id);

      // First validate credentials format
      const validation = await adapter.validateCredentials(credentials);
      if (!validation) {
        await this.updateHealthStatus(tenantId, providerCode, 'unhealthy');
        return {
          success: false,
          message: 'Credentials are invalid or incomplete',
          latencyMs: Date.now() - startTime,
          validationErrors: ['Credential format validation failed'],
        };
      }

      // Actually test the connection by calling the provider's API
      this.logger.log(`Testing connection to ${providerCode} for tenant ${tenantId}`);
      const healthResult = await adapter.testConnection(credentials);
      const latencyMs = Date.now() - startTime;

      // Update health status based on result
      await this.updateHealthStatus(tenantId, providerCode, healthResult.healthy ? 'healthy' : 'unhealthy');

      if (healthResult.healthy) {
        return {
          success: true,
          message: `Successfully connected to ${providerCode}. API credentials are working.`,
          latencyMs: healthResult.latencyMs || latencyMs,
          details: {
            environment: config.environment,
            credentialKeys: Object.keys(credentials),
            healthStatus: 'healthy',
            lastChecked: new Date().toISOString(),
            providerResponse: healthResult.message,
          },
        };
      } else {
        return {
          success: false,
          message: healthResult.message || `Connection to ${providerCode} failed`,
          latencyMs: healthResult.latencyMs || latencyMs,
          details: {
            environment: config.environment,
            healthStatus: 'unhealthy',
            lastChecked: new Date().toISOString(),
          },
        };
      }
    } catch (error: any) {
      const latencyMs = Date.now() - startTime;

      // Update health status
      await this.updateHealthStatus(tenantId, providerCode, 'unhealthy');

      this.logger.error(`Connection test failed for ${providerCode}: ${error.message}`);

      // Provide user-friendly error messages
      let userMessage = `Connection failed: ${error.message}`;
      if (error.message?.includes('401') || error.message?.includes('403') || error.message?.includes('Unauthorized')) {
        userMessage = 'Authentication failed. Please check your API credentials are correct.';
      } else if (error.message?.includes('ENOTFOUND') || error.message?.includes('ECONNREFUSED')) {
        userMessage = 'Could not reach the provider API. Please check your network connection.';
      } else if (error.message?.includes('timeout')) {
        userMessage = 'Connection timed out. The provider may be experiencing issues.';
      }

      return {
        success: false,
        message: userMessage,
        latencyMs,
        details: {
          healthStatus: 'unhealthy',
          lastChecked: new Date().toISOString(),
        },
      };
    }
  }

  /**
   * Get credential fields for a provider from catalog
   */
  private async getProviderCredentialFields(providerCode: string): Promise<Array<{ key: string; label: string; type: string; required?: boolean }>> {
    const result = await prisma.$queryRaw<any[]>`
      SELECT credential_schema as "credentialSchema"
      FROM public.provider_catalog
      WHERE code = ${providerCode}
    `;

    if (!result.length) {
      return [];
    }

    const schema = result[0].credentialSchema || {};
    return this.parseCredentialSchema(providerCode, schema);
  }

  /**
   * Test credentials BEFORE saving them to vault
   * This allows users to verify credentials work before committing them
   */
  async testCredentialsBeforeSave(
    tenantId: string,
    providerCode: string,
    credentials: Record<string, string>
  ): Promise<TestConnectionResult> {
    const startTime = Date.now();

    try {
      // Validate provider exists
      const providerExists = await this.validateProviderExists(providerCode);
      if (!providerExists) {
        return {
          success: false,
          message: `Provider '${providerCode}' not found in catalog`,
          latencyMs: Date.now() - startTime,
        };
      }

      // Get adapter
      const adapter = await this.adapterFactory.getAdapter(providerCode);

      // First validate credentials format
      const isValid = await adapter.validateCredentials(credentials);
      if (!isValid) {
        return {
          success: false,
          message: 'Credentials are invalid or incomplete. Please check all required fields.',
          latencyMs: Date.now() - startTime,
          validationErrors: ['Missing or invalid credential fields'],
        };
      }

      // Actually test the connection by calling the provider's API
      this.logger.log(`Pre-save connection test for ${providerCode}`);
      const healthResult = await adapter.testConnection(credentials);
      const latencyMs = Date.now() - startTime;

      if (healthResult.healthy) {
        return {
          success: true,
          message: `Credentials verified successfully! Connected to ${providerCode}.`,
          latencyMs: healthResult.latencyMs || latencyMs,
          details: {
            credentialKeys: Object.keys(credentials),
            providerResponse: healthResult.message,
          },
        };
      } else {
        return {
          success: false,
          message: healthResult.message || 'Could not connect to provider with these credentials',
          latencyMs: healthResult.latencyMs || latencyMs,
        };
      }
    } catch (error: any) {
      const latencyMs = Date.now() - startTime;

      this.logger.error(`Pre-save test failed for ${providerCode}: ${error.message}`);

      // Provide user-friendly error messages
      let userMessage = `Test failed: ${error.message}`;
      if (error.message?.includes('401') || error.message?.includes('403') || error.message?.includes('Unauthorized')) {
        userMessage = 'Authentication failed. These credentials appear to be invalid.';
      } else if (error.message?.includes('ENOTFOUND') || error.message?.includes('ECONNREFUSED')) {
        userMessage = 'Could not reach the provider API. Please check your network connection.';
      } else if (error.message?.includes('timeout')) {
        userMessage = 'Connection timed out. The provider may be experiencing issues.';
      }

      return {
        success: false,
        message: userMessage,
        latencyMs,
      };
    }
  }

  /**
   * Remove a provider configuration
   */
  async removeConfig(tenantId: string, providerCode: string): Promise<void> {
    const schemaName = this.getTenantSchema(tenantId);

    const config = await this.getConfig(tenantId, providerCode);
    if (!config) {
      throw new NotFoundException(`Provider '${providerCode}' is not configured`);
    }

    // Note: Vault secrets would need to be deleted separately
    // For now, just mark as inactive in database

    await prisma.$executeRawUnsafe(`
      UPDATE "${schemaName}".provider_configs
      SET status = 'inactive', updated_at = NOW()
      WHERE provider_code = $1
    `, providerCode);

    this.logger.log(`Removed provider config ${providerCode} for tenant ${tenantId}`);
  }

  /**
   * Get list of available providers with configuration status
   */
  async getAvailableProviders(tenantId: string): Promise<Array<{
    code: string;
    name: string;
    category: string;
    description?: string;
    isConfigured: boolean;
    status?: string;
    healthStatus?: string;
    credentialFields: Array<{ key: string; label: string; type: string }>;
  }>> {
    // Get all providers from catalog
    const catalogProviders = await prisma.$queryRaw<any[]>`
      SELECT code, name, category, description, credential_schema as "credentialSchema"
      FROM public.provider_catalog
      WHERE is_active = true
      ORDER BY name
    `;

    // Get tenant's configured providers
    const configs = await this.listConfigs(tenantId);
    const configMap = new Map(configs.map(c => [c.providerCode, c]));

    return catalogProviders.map(provider => {
      const config = configMap.get(provider.code);
      const schema = provider.credentialSchema || {};

      // Parse credential schema to get field definitions
      const credentialFields = this.parseCredentialSchema(provider.code, schema);

      return {
        code: provider.code,
        name: provider.name,
        category: provider.category,
        description: provider.description,
        isConfigured: config?.status === 'active',
        status: config?.status,
        healthStatus: config?.healthStatus,
        credentialFields,
      };
    });
  }

  /**
   * Parse credential schema to get form fields with help text
   */
  private parseCredentialSchema(providerCode: string, schema: Record<string, any>): Array<{ key: string; label: string; type: string; required?: boolean; placeholder?: string; helpText?: string }> {
    // Default field mappings based on common patterns - includes help text for users
    const defaultFields: Record<string, Array<{ key: string; label: string; type: string; required?: boolean; placeholder?: string; helpText?: string }>> = {
      equifax: [
        { key: 'api_key', label: 'API Key', type: 'password', placeholder: 'eq_xxxx...', helpText: 'Found in your Equifax developer portal' },
        { key: 'api_secret', label: 'API Secret', type: 'password', placeholder: 'secret_xxxx...', helpText: 'Keep this secret secure' },
        { key: 'client_id', label: 'Client ID', type: 'text', placeholder: 'client-xxxx', helpText: 'Your Equifax client identifier' },
      ],
      experian: [
        { key: 'username', label: 'Username', type: 'text', placeholder: 'your-username', helpText: 'Experian account username' },
        { key: 'password', label: 'Password', type: 'password', placeholder: '••••••••', helpText: 'Experian account password' },
        { key: 'subscriber_code', label: 'Subscriber Code', type: 'text', placeholder: 'SUB123', helpText: 'Your assigned subscriber code' },
      ],
      veriff: [
        { key: 'api_key', label: 'API Key', type: 'password', placeholder: 'vf_xxxx...', helpText: 'From your Veriff dashboard at veriff.com' },
        { key: 'api_secret', label: 'API Secret', type: 'password', placeholder: 'secret_xxxx...', helpText: 'From your Veriff dashboard' },
      ],
      ofac: [
        { key: 'api_key', label: 'API Key', type: 'password', placeholder: 'ofac_xxxx...', helpText: 'OFAC screening API key' },
      ],
      transunion: [
        { key: 'api_key', label: 'API Key', type: 'password', placeholder: 'tu_xxxx...', helpText: 'TransUnion API key from your portal' },
        { key: 'api_secret', label: 'API Secret', type: 'password', placeholder: 'secret_xxxx...', helpText: 'TransUnion API secret' },
        { key: 'subscriber_id', label: 'Subscriber ID', type: 'text', placeholder: 'SUB123', helpText: 'Your subscriber identifier' },
      ],
      wathq: [
        { key: 'api_key', label: 'API Key', type: 'password', placeholder: 'wathq_xxxx...', helpText: 'From your Wathq developer portal at wathq.sa' },
      ],
      wathiq: [
        { key: 'api_key', label: 'API Key', type: 'password', placeholder: 'Enter your Wathiq API key', helpText: 'From your Wathq developer portal at wathq.sa' },
      ],
      // Test providers - optional keys
      randomuser: [
        { key: 'api_key', label: 'API Key', type: 'password', required: false, placeholder: 'Optional', helpText: 'RandomUser API is free and works without a key' },
      ],
      dummyjson: [
        { key: 'api_key', label: 'API Key', type: 'password', required: false, placeholder: 'Optional', helpText: 'DummyJSON is free for testing - no key needed' },
      ],
      jsonplaceholder: [
        { key: 'api_key', label: 'API Key', type: 'password', required: false, placeholder: 'Optional', helpText: 'JSONPlaceholder is free and works without a key' },
      ],
      openlibrary: [
        { key: 'api_key', label: 'API Key', type: 'password', required: false, placeholder: 'Optional', helpText: 'OpenLibrary is free and works without a key' },
      ],
    };

    // Return default fields if available
    if (defaultFields[providerCode]) {
      return defaultFields[providerCode];
    }

    // Try parsing from schema.fields if available (new format)
    if (schema.fields && Array.isArray(schema.fields)) {
      return schema.fields.map((field: any) => ({
        key: field.key,
        label: field.label || this.keyToLabel(field.key),
        type: field.type || this.inferFieldType(field.key),
        required: field.required !== false,
        placeholder: field.placeholder,
        helpText: field.helpText || field.description,
      }));
    }

    // Parse from schema.required array (legacy format)
    if (schema.required && Array.isArray(schema.required)) {
      return schema.required.map((key: string) => ({
        key,
        label: this.keyToLabel(key),
        type: this.inferFieldType(key),
        required: true,
      }));
    }

    // Default fallback
    return [{ key: 'api_key', label: 'API Key', type: 'password', required: true, placeholder: 'Enter API key' }];
  }

  /**
   * Convert a key like "api_key" to "Api Key"
   */
  private keyToLabel(key: string): string {
    return key.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  /**
   * Infer field type from key name
   */
  private inferFieldType(key: string): string {
    const lowerKey = key.toLowerCase();
    if (lowerKey.includes('password') || lowerKey.includes('secret') || lowerKey.includes('key') || lowerKey.includes('token')) {
      return 'password';
    }
    return 'text';
  }

  /**
   * Update health status for a provider config
   */
  private async updateHealthStatus(tenantId: string, providerCode: string, status: 'healthy' | 'unhealthy'): Promise<void> {
    const schemaName = this.getTenantSchema(tenantId);

    await prisma.$executeRawUnsafe(`
      UPDATE "${schemaName}".provider_configs
      SET health_status = $1, last_health_check = NOW(), updated_at = NOW()
      WHERE provider_code = $2
    `, status, providerCode);
  }

  /**
   * Validate provider exists in catalog
   */
  private async validateProviderExists(providerCode: string): Promise<boolean> {
    const result = await prisma.$queryRaw<any[]>`
      SELECT 1 FROM public.provider_catalog WHERE code = ${providerCode} AND is_active = true
    `;
    return result.length > 0;
  }

  /**
   * Get tenant schema name from tenant ID
   */
  private getTenantSchema(tenantId: string): string {
    return `tenant_${tenantId.replace(/-/g, '_')}`;
  }

  /**
   * Map database row to config object
   */
  private mapToConfig(row: any): TenantProviderConfig {
    return {
      id: row.id,
      providerCode: row.providerCode,
      name: row.name,
      environment: row.environment,
      isByok: row.isByok,
      status: row.status,
      healthStatus: row.healthStatus,
      lastHealthCheck: row.lastHealthCheck?.toISOString(),
      createdAt: row.createdAt?.toISOString(),
      updatedAt: row.updatedAt?.toISOString(),
    };
  }
}
