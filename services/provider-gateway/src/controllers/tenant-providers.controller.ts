import { Controller, Get, Post, Delete, Param, Body, Headers, Logger, BadRequestException } from '@nestjs/common';
import {
  TenantProviderService,
  TenantProviderConfig,
  ConfigureProviderRequest,
  TestConnectionResult,
} from '../services/tenant-provider.service';

@Controller('tenant/providers')
export class TenantProvidersController {
  private readonly logger = new Logger(TenantProvidersController.name);

  constructor(private readonly tenantProviderService: TenantProviderService) {}

  /**
   * GET /tenant/providers
   * Get all available providers with configuration status for current tenant
   */
  @Get()
  async getAvailableProviders(@Headers('x-tenant-id') tenantId: string) {
    this.validateTenantId(tenantId);
    this.logger.log(`Listing available providers for tenant ${tenantId}`);
    return this.tenantProviderService.getAvailableProviders(tenantId);
  }

  /**
   * GET /tenant/providers/configured
   * Get only configured providers for current tenant
   */
  @Get('configured')
  async getConfiguredProviders(@Headers('x-tenant-id') tenantId: string): Promise<TenantProviderConfig[]> {
    this.validateTenantId(tenantId);
    this.logger.log(`Listing configured providers for tenant ${tenantId}`);
    return this.tenantProviderService.listConfigs(tenantId);
  }

  /**
   * GET /tenant/providers/:code
   * Get configuration for a specific provider
   */
  @Get(':code')
  async getProviderConfig(
    @Headers('x-tenant-id') tenantId: string,
    @Param('code') providerCode: string,
  ): Promise<TenantProviderConfig | { isConfigured: false }> {
    this.validateTenantId(tenantId);
    this.logger.log(`Getting provider config for ${providerCode}, tenant ${tenantId}`);

    const config = await this.tenantProviderService.getConfig(tenantId, providerCode);
    if (!config) {
      return { isConfigured: false };
    }
    return config;
  }

  /**
   * POST /tenant/providers/:code/configure
   * Configure a provider with BYOK credentials
   */
  @Post(':code/configure')
  async configureProvider(
    @Headers('x-tenant-id') tenantId: string,
    @Param('code') providerCode: string,
    @Body() body: { credentials: Record<string, string>; name?: string; environment?: 'sandbox' | 'production' },
  ): Promise<TenantProviderConfig> {
    this.validateTenantId(tenantId);
    this.logger.log(`Configuring provider ${providerCode} for tenant ${tenantId}`);

    if (!body.credentials || Object.keys(body.credentials).length === 0) {
      throw new BadRequestException('Credentials are required');
    }

    return this.tenantProviderService.configureProvider(tenantId, {
      providerCode,
      name: body.name,
      environment: body.environment,
      credentials: body.credentials,
    });
  }

  /**
   * POST /tenant/providers/:code/test
   * Test connection to a configured provider (uses stored credentials)
   */
  @Post(':code/test')
  async testConnection(
    @Headers('x-tenant-id') tenantId: string,
    @Param('code') providerCode: string,
  ): Promise<TestConnectionResult> {
    this.validateTenantId(tenantId);
    this.logger.log(`Testing connection for ${providerCode}, tenant ${tenantId}`);

    return this.tenantProviderService.testConnection(tenantId, providerCode);
  }

  /**
   * POST /tenant/providers/:code/test-credentials
   * Test credentials BEFORE saving them (validates they work with provider API)
   */
  @Post(':code/test-credentials')
  async testCredentialsBeforeSave(
    @Headers('x-tenant-id') tenantId: string,
    @Param('code') providerCode: string,
    @Body() body: { credentials: Record<string, string> },
  ): Promise<TestConnectionResult> {
    this.validateTenantId(tenantId);
    this.logger.log(`Pre-save credential test for ${providerCode}, tenant ${tenantId}`);

    if (!body.credentials || Object.keys(body.credentials).length === 0) {
      return {
        success: false,
        message: 'Credentials are required for testing',
      };
    }

    return this.tenantProviderService.testCredentialsBeforeSave(tenantId, providerCode, body.credentials);
  }

  /**
   * POST /tenant/providers/:code/validate
   * Validate credentials format (no API call, just format check)
   */
  @Post(':code/validate')
  async validateCredentials(
    @Headers('x-tenant-id') tenantId: string,
    @Param('code') providerCode: string,
    @Body() body: { credentials: Record<string, string> },
  ): Promise<{ valid: boolean; errors: string[] }> {
    this.validateTenantId(tenantId);
    this.logger.log(`Validating credentials for ${providerCode}, tenant ${tenantId}`);

    if (!body.credentials) {
      return { valid: false, errors: ['Credentials object is required'] };
    }

    return this.tenantProviderService.validateCredentials(providerCode, body.credentials);
  }

  /**
   * DELETE /tenant/providers/:code
   * Remove a provider configuration
   */
  @Delete(':code')
  async removeConfig(
    @Headers('x-tenant-id') tenantId: string,
    @Param('code') providerCode: string,
  ): Promise<{ success: boolean }> {
    this.validateTenantId(tenantId);
    this.logger.log(`Removing provider config for ${providerCode}, tenant ${tenantId}`);

    await this.tenantProviderService.removeConfig(tenantId, providerCode);
    return { success: true };
  }

  private validateTenantId(tenantId: string): void {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required');
    }
  }
}
