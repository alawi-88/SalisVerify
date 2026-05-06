import { Injectable, Logger } from '@nestjs/common';
import { AdapterFactory } from '../adapters/adapter-factory';
import { VaultCredentialService } from './vault-credential.service';
import { ProviderCatalogService } from './provider-catalog.service';
import { TenantProviderService } from './tenant-provider.service';
import { NormalizedInput, NormalizedOutput } from '../adapters/base.adapter';

export interface ExecuteCheckRequest {
  tenantId: string;
  providerConfigId: string;
  providerCode: string;
  operation: string;
  input: NormalizedInput;
  isByok: boolean;
  config?: Record<string, unknown>;
}

export interface ProviderStats {
  totalProviders: number;
  activeProviders: number;
  withApiConfig: number;
  loadedAdapters: number;
  staticAdapters: number;
  configurableAdapters: number;
  lastRefresh: Date | null;
}

@Injectable()
export class ProviderGatewayService {
  private readonly logger = new Logger(ProviderGatewayService.name);

  constructor(
    private readonly adapterFactory: AdapterFactory,
    private readonly vaultService: VaultCredentialService,
    private readonly catalogService: ProviderCatalogService,
    private readonly tenantProviderService: TenantProviderService,
  ) {}

  async executeCheck(request: ExecuteCheckRequest): Promise<NormalizedOutput> {
    const startTime = Date.now();
    try {
      // Use async adapter loading for dynamic provider support
      const adapter = await this.adapterFactory.getAdapter(request.providerCode);

      let credentials: Record<string, string>;
      if (request.isByok) {
        credentials = await this.vaultService.getCredentials(request.tenantId, request.providerConfigId);
      } else {
        // Auto-detect: check if tenant has BYOK credentials for this provider
        const tenantConfig = await this.tenantProviderService.getConfig(request.tenantId, request.providerCode);
        if (tenantConfig && tenantConfig.isByok) {
          try {
            this.logger.debug({
              message: 'Auto-detected BYOK credentials for provider',
              providerCode: request.providerCode,
              tenantId: request.tenantId,
              configId: tenantConfig.id,
            });
            credentials = await this.vaultService.getCredentials(request.tenantId, tenantConfig.id);
          } catch (vaultError: any) {
            this.logger.warn({
              message: 'Failed to retrieve BYOK credentials from vault, falling back to mock credentials',
              providerCode: request.providerCode,
              error: vaultError.message,
            });
            credentials = { api_key: `MOCK_${request.providerCode.toUpperCase()}_KEY` };
          }
        } else {
          // Use mock credentials for non-BYOK (Salis-managed) providers
          credentials = { api_key: `MOCK_${request.providerCode.toUpperCase()}_KEY` };
        }
      }

      const result = await adapter.execute(request.operation, request.input, credentials, request.config || {});

      this.logger.log({
        providerCode: request.providerCode,
        operation: request.operation,
        latencyMs: Date.now() - startTime,
        status: result.status,
      });

      return result;
    } catch (error: any) {
      this.logger.error({
        providerCode: request.providerCode,
        operation: request.operation,
        error: error.message,
        latencyMs: Date.now() - startTime,
      });

      return {
        status: 'error',
        resultCode: 'EXECUTION_FAILED',
        resultMessage: error.message,
        data: {},
      };
    }
  }

  /**
   * List all available provider codes
   */
  listProviders(): string[] {
    return this.adapterFactory.listProviders();
  }

  /**
   * Check if a provider adapter is available
   */
  hasProvider(providerCode: string): boolean {
    return this.adapterFactory.hasAdapter(providerCode);
  }

  /**
   * Get provider/adapter statistics (catalog + runtime)
   */
  async getStats(): Promise<ProviderStats> {
    const dbCounts = await this.catalogService.getProviderCounts();
    const adapterStats = this.adapterFactory.getStats();

    return {
      totalProviders: dbCounts.total,
      activeProviders: dbCounts.active,
      withApiConfig: dbCounts.configured,
      loadedAdapters: adapterStats.total,
      staticAdapters: adapterStats.static,
      configurableAdapters: adapterStats.configurable,
      lastRefresh: adapterStats.lastRefresh,
    };
  }

  /**
   * Force refresh provider configurations from database
   */
  async refreshConfigurations(): Promise<void> {
    await this.adapterFactory.refreshConfigurations();
  }

  /**
   * Get the API configuration for a specific provider (for debugging)
   */
  getProviderConfig(providerCode: string) {
    return this.adapterFactory.getProviderConfig(providerCode);
  }
}
