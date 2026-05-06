import { Controller, Get, Param, Logger } from '@nestjs/common';
import { ProviderCatalogService, ProviderCatalogEntry, RuleField, CheckType } from '../services/provider-catalog.service';

@Controller('providers')
export class ProvidersController {
  private readonly logger = new Logger(ProvidersController.name);

  constructor(private readonly catalogService: ProviderCatalogService) {}

  /**
   * GET /providers
   * List all providers with their check types
   */
  @Get()
  async listProviders(): Promise<ProviderCatalogEntry[]> {
    this.logger.log('Listing all providers');
    return this.catalogService.listProviders();
  }

  /**
   * GET /providers/codes
   * Get simple list of provider codes for dropdowns
   */
  @Get('codes')
  async listProviderCodes(): Promise<Array<{ code: string; name: string; category: string }>> {
    return this.catalogService.listProviderCodes();
  }

  /**
   * GET /providers/:code
   * Get single provider details with check types
   */
  @Get(':code')
  async getProvider(@Param('code') code: string): Promise<ProviderCatalogEntry> {
    this.logger.log(`Getting provider: ${code}`);
    return this.catalogService.getProvider(code);
  }

  /**
   * GET /providers/:code/check-types
   * Get all check types for a provider
   */
  @Get(':code/check-types')
  async getCheckTypes(@Param('code') code: string): Promise<CheckType[]> {
    this.logger.log(`Getting check types for provider: ${code}`);
    return this.catalogService.getCheckTypes(code);
  }

  /**
   * GET /providers/:code/check-types/:checkType/fields
   * Get rule fields for a specific check type
   */
  @Get(':code/check-types/:checkType/fields')
  async getRuleFields(
    @Param('code') code: string,
    @Param('checkType') checkType: string,
  ): Promise<RuleField[]> {
    this.logger.log(`Getting rule fields for ${code}/${checkType}`);
    return this.catalogService.getRuleFields(code, checkType);
  }
}
