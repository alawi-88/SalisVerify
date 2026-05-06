import { Controller, Get, Post, Put, Delete, Param, Body, Query, Logger, HttpCode } from '@nestjs/common';
import {
  ProviderConfigService,
  CreateProviderRequest,
  UpdateProviderRequest,
  CreateCheckTypeRequest,
  UpdateCheckTypeRequest,
} from '../services/provider-config.service';
import { ProviderGatewayService } from '../services/provider-gateway.service';
import { ProviderCatalogService } from '../services/provider-catalog.service';
import { ProviderApiConfig } from '../adapters/configurable.adapter';
import { YamlLoaderService } from '../services/yaml-loader.service';

@Controller('admin/providers')
export class ProviderConfigController {
  private readonly logger = new Logger(ProviderConfigController.name);

  constructor(
    private readonly configService: ProviderConfigService,
    private readonly gatewayService: ProviderGatewayService,
    private readonly catalogService: ProviderCatalogService,
    private readonly yamlLoader: YamlLoaderService,
  ) {}

  // ==========================================
  // STATIC ROUTES (must come before :code param routes)
  // ==========================================

  /**
   * GET /admin/providers
   * Get provider statistics
   */
  @Get()
  async getStats() {
    return this.gatewayService.getStats();
  }

  /**
   * GET /admin/providers/list
   * List all providers including inactive ones (for admin management)
   */
  @Get('list')
  async listAllProviders() {
    this.logger.log('Listing all providers (including inactive)');
    return this.catalogService.listProviders(true);
  }

  /**
   * POST /admin/providers/validate
   * Validate an API configuration without saving
   */
  @Post('validate')
  validateConfig(@Body() apiConfig: Partial<ProviderApiConfig>) {
    return this.configService.validateApiConfig(apiConfig);
  }

  /**
   * POST /admin/providers/refresh
   * Force refresh all provider configurations
   */
  @Post('refresh')
  async refreshConfigurations() {
    this.logger.log('Manually refreshing provider configurations');
    await this.gatewayService.refreshConfigurations();
    const stats = await this.gatewayService.getStats();
    return { success: true, stats };
  }

  /**
   * GET /admin/providers/available
   * List available YAML provider definitions
   */
  @Get('available')
  async listAvailableProviders() {
    this.logger.log('Listing available YAML provider definitions');
    const providers = await this.yamlLoader.listProviders();
    return { providers };
  }

  /**
   * POST /admin/providers/import/:code
   * Import a provider from YAML definition
   * Creates the provider and all its check types from the YAML file
   */
  @Post('import/:code')
  async importFromYaml(@Param('code') code: string) {
    this.logger.log(`Importing provider from YAML: ${code}`);

    // Load the YAML definition
    const definition = await this.yamlLoader.loadProvider(code);

    // Convert to create request format
    const request = this.yamlLoader.toCreateRequest(definition);

    // Create the provider with extended check type info
    const result = await this.createProviderFromYaml(definition);

    // Refresh adapter cache
    await this.gatewayService.refreshConfigurations();

    return {
      success: true,
      provider: {
        id: result.id,
        code: result.code,
        checkTypesCreated: result.checkTypesCreated,
      },
    };
  }

  /**
   * Create provider from YAML definition with full check type details
   */
  private async createProviderFromYaml(definition: any): Promise<{ id: string; code: string; checkTypesCreated: number }> {
    // Build checkTypes map for ProviderApiConfig
    const checkTypesMap: Record<string, any> = {};
    for (const ct of definition.checkTypes) {
      checkTypesMap[ct.code] = {
        method: ct.endpointConfig.method,
        path: ct.endpointConfig.path,
        queryTemplate: ct.endpointConfig.queryTemplate,
        bodyTemplate: ct.endpointConfig.bodyTemplate,
        headers: ct.endpointConfig.headers,
        fieldMappings: ct.endpointConfig.fieldMappings,
      };
    }

    // Create provider with API config
    const request: CreateProviderRequest = {
      code: definition.code,
      name: definition.name,
      category: definition.category || 'custom',
      description: definition.description,
      documentationUrl: definition.documentationUrl,
      credentialSchema: definition.credentialSchema,
      apiConfig: {
        providerCode: definition.code,
        providerName: definition.name,
        baseUrl: definition.apiConfig.baseUrl,
        auth: definition.apiConfig.auth,
        timeout: definition.apiConfig.timeout || 30000,
        retry: definition.apiConfig.retry || {
          maxAttempts: 3,
          delayMs: 1000,
          backoffMultiplier: 2,
        },
        checkTypes: checkTypesMap,
      },
    };

    // Create provider (this also creates check types from extractedEndpoints)
    const result = await this.configService.createProvider(request);

    // Now create detailed check types with inputFields and ruleFields
    let checkTypesCreated = 0;
    for (const ct of definition.checkTypes) {
      try {
        await this.configService.createCheckType(definition.code, {
          code: ct.code,
          name: ct.name,
          description: ct.description,
          inputFields: ct.inputFields,
          ruleFields: ct.ruleFields,
          endpointConfig: ct.endpointConfig,
          sampleResponse: ct.sampleResponse,
        });
        checkTypesCreated++;
      } catch (err: any) {
        // Check type might already exist from extractedEndpoints
        if (!err.message?.includes('already exists')) {
          this.logger.warn(`Failed to create check type ${ct.code}: ${err.message}`);
        }
      }
    }

    return {
      id: result.id,
      code: result.code,
      checkTypesCreated: checkTypesCreated || result.checkTypesCreated,
    };
  }

  /**
   * POST /admin/providers
   * Create a new provider
   */
  @Post()
  async createProvider(@Body() request: CreateProviderRequest) {
    this.logger.log(`Creating provider: ${request.code}`);
    this.logger.log(`Extracted endpoints count: ${request.extractedEndpoints?.length || 0}`);
    if (request.extractedEndpoints?.length) {
      this.logger.log(`Endpoints: ${request.extractedEndpoints.map(e => e.name).join(', ')}`);
    }
    const result = await this.configService.createProvider(request);
    this.logger.log(`Provider created. Check types created: ${result.checkTypesCreated}`);
    // Refresh adapter cache
    await this.gatewayService.refreshConfigurations();
    return result;
  }

  // ==========================================
  // PARAMETERIZED ROUTES (must come after static routes)
  // ==========================================

  /**
   * GET /admin/providers/:code
   * Get full provider configuration (including API config)
   */
  @Get(':code')
  async getProviderConfig(@Param('code') code: string) {
    this.logger.log(`Getting full config for provider: ${code}`);
    return this.configService.getFullProviderConfig(code);
  }

  /**
   * PUT /admin/providers/:code
   * Update a provider
   */
  @Put(':code')
  async updateProvider(@Param('code') code: string, @Body() request: UpdateProviderRequest) {
    this.logger.log(`Updating provider: ${code}`);
    await this.configService.updateProvider(code, request);
    await this.gatewayService.refreshConfigurations();
    return { success: true };
  }

  /**
   * PUT /admin/providers/:code/api
   * Update provider API configuration
   */
  @Put(':code/api')
  async updateApiConfig(@Param('code') code: string, @Body() apiConfig: Partial<ProviderApiConfig>) {
    this.logger.log(`Updating API config for provider: ${code}`);

    // Validate configuration
    const validation = this.configService.validateApiConfig(apiConfig);
    if (!validation.valid) {
      return { success: false, errors: validation.errors };
    }

    await this.configService.updateApiConfig(code, apiConfig);
    await this.gatewayService.refreshConfigurations();
    return { success: true };
  }

  /**
   * DELETE /admin/providers/:code
   * Delete a provider (soft delete by default, ?hard=true for permanent deletion)
   */
  @Delete(':code')
  async deleteProvider(
    @Param('code') code: string,
    @Query('hard') hard?: string,
  ) {
    const hardDelete = hard === 'true';
    this.logger.log(`${hardDelete ? 'Hard' : 'Soft'} deleting provider: ${code}`);
    await this.configService.deleteProvider(code, hardDelete);
    await this.gatewayService.refreshConfigurations();
    return { success: true };
  }

  /**
   * POST /admin/providers/:code/check-types
   * Create a new check type for a provider
   */
  @Post(':code/check-types')
  async createCheckType(@Param('code') code: string, @Body() request: CreateCheckTypeRequest) {
    this.logger.log(`Creating check type: ${code}/${request.code}`);
    const result = await this.configService.createCheckType(code, request);
    await this.gatewayService.refreshConfigurations();
    return result;
  }

  /**
   * PUT /admin/providers/:code/check-types/:checkType
   * Update a check type
   */
  @Put(':code/check-types/:checkType')
  async updateCheckType(
    @Param('code') code: string,
    @Param('checkType') checkType: string,
    @Body() request: UpdateCheckTypeRequest,
  ) {
    this.logger.log(`Updating check type: ${code}/${checkType}`);
    await this.configService.updateCheckType(code, checkType, request);
    await this.gatewayService.refreshConfigurations();
    return { success: true };
  }

  /**
   * POST /admin/providers/:code/check-types/:checkType/test
   * Test a check type with provided credentials and input parameters.
   * Returns raw API response for use as sample response.
   */
  @Post(':code/check-types/:checkType/test')
  async testCheckType(
    @Param('code') code: string,
    @Param('checkType') checkType: string,
    @Body() body: {
      credentials: Record<string, string>;
      inputParams: Record<string, unknown>;
    },
  ) {
    this.logger.log(`Testing check type: ${code}/${checkType}`);
    return this.configService.testCheckType(code, checkType, body.credentials, body.inputParams);
  }

  /**
   * DELETE /admin/providers/:code/check-types/:checkType
   * Delete a check type (soft delete by default, ?hard=true for permanent deletion)
   */
  @Delete(':code/check-types/:checkType')
  @HttpCode(204)
  async deleteCheckType(
    @Param('code') code: string,
    @Param('checkType') checkType: string,
    @Query('hard') hard?: string,
  ) {
    const hardDelete = hard === 'true';
    this.logger.log(`${hardDelete ? 'Hard' : 'Soft'} deleting check type: ${code}/${checkType}`);
    await this.configService.deleteCheckType(code, checkType, hardDelete);
    await this.gatewayService.refreshConfigurations();
  }
}
