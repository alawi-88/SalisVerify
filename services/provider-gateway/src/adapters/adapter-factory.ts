import { Injectable, Logger, OnModuleInit, NotFoundException } from '@nestjs/common';
import { IProviderAdapter } from './base.adapter';
import { EquifaxAdapter } from './equifax.adapter';
import { ConfigurableAdapter, ProviderApiConfig, EndpointConfig } from './configurable.adapter';
import { prisma } from '@salis/database';

interface ProviderConfigRow {
  code: string;
  name: string;
  api_config: ProviderApiConfig | null;
  check_types: Array<{
    code: string;
    endpoint_config: EndpointConfig | null;
    input_fields: Array<{ name: string; placeholder?: string }> | null;
  }>;
}

@Injectable()
export class AdapterFactory implements OnModuleInit {
  private readonly logger = new Logger(AdapterFactory.name);
  private readonly adapters: Map<string, IProviderAdapter> = new Map();
  private readonly staticAdapters: Map<string, IProviderAdapter> = new Map();
  private configCache: Map<string, ProviderApiConfig> = new Map();
  private lastCacheRefresh: Date | null = null;
  private readonly cacheRefreshInterval = 5 * 60 * 1000; // 5 minutes

  constructor() {
    // Register static/hardcoded adapters for backwards compatibility
    this.registerStatic(new EquifaxAdapter());
    this.logger.log(`Registered ${this.staticAdapters.size} static provider adapters`);
  }

  async onModuleInit() {
    // Load configurable adapters from database on startup
    await this.loadConfigurableAdapters();
  }

  /**
   * Register a static adapter (hardcoded, not from database)
   */
  private registerStatic(adapter: IProviderAdapter): void {
    this.staticAdapters.set(adapter.providerCode, adapter);
    this.adapters.set(adapter.providerCode, adapter);
  }

  /**
   * Load provider configurations from database and create configurable adapters
   */
  async loadConfigurableAdapters(): Promise<void> {
    try {
      this.logger.log('Loading provider configurations from database...');

      const providers = await prisma.$queryRaw<any[]>`
        SELECT
          p.code,
          p.name,
          p.api_config,
          COALESCE(
            json_agg(
              json_build_object(
                'code', ct.code,
                'endpoint_config', ct.endpoint_config,
                'input_fields', ct.input_fields
              )
            ) FILTER (WHERE ct.id IS NOT NULL AND ct.endpoint_config IS NOT NULL),
            '[]'
          ) as check_types
        FROM public.provider_catalog p
        LEFT JOIN public.provider_check_types ct ON p.id = ct.provider_id AND ct.is_active = true
        WHERE p.is_active = true AND p.api_config IS NOT NULL
        GROUP BY p.id, p.code, p.name, p.api_config
      `;

      let loadedCount = 0;

      for (const provider of providers) {
        try {
          const config = this.buildProviderConfig(provider);
          if (config) {
            // Cache the configuration
            this.configCache.set(provider.code, config);

            // Create and register the adapter (only if no static adapter exists)
            if (!this.staticAdapters.has(provider.code)) {
              const adapter = new ConfigurableAdapter(config);
              this.adapters.set(provider.code, adapter);
              loadedCount++;
              this.logger.log(`Loaded configurable adapter for ${provider.code}`);
            } else {
              this.logger.log(`Skipping ${provider.code} - static adapter takes precedence`);
            }
          }
        } catch (error) {
          this.logger.error(`Failed to load adapter for ${provider.code}:`, error);
        }
      }

      this.lastCacheRefresh = new Date();
      this.logger.log(`Loaded ${loadedCount} configurable adapters from database`);
      this.logger.log(`Total adapters available: ${this.adapters.size}`);
    } catch (error) {
      this.logger.error('Failed to load configurable adapters:', error);
    }
  }

  /**
   * Build a complete ProviderApiConfig from database rows
   */
  private buildProviderConfig(provider: any): ProviderApiConfig | null {
    if (!provider.api_config) {
      return null;
    }

    const apiConfig = provider.api_config as ProviderApiConfig;
    const checkTypes: Record<string, EndpointConfig> = {};

    // First, include check types from api_config as a base (these are from OpenAPI import)
    if (apiConfig.checkTypes) {
      Object.assign(checkTypes, apiConfig.checkTypes);
    }

    // Then OVERRIDE with endpoint configs from provider_check_types table
    // These are the authoritative configs that can be edited individually
    const inputFieldsByCheckType: Record<string, Array<{ name: string; placeholder?: string }>> = {};
    if (Array.isArray(provider.check_types)) {
      for (const ct of provider.check_types) {
        if (ct.code && ct.endpoint_config) {
          checkTypes[ct.code] = ct.endpoint_config;
        }
        if (ct.code && ct.input_fields) {
          inputFieldsByCheckType[ct.code] = ct.input_fields;
        }
      }
    }

    return {
      ...apiConfig,
      providerCode: provider.code,
      providerName: provider.name,
      checkTypes,
      inputFieldsByCheckType,
    };
  }

  /**
   * Get an adapter for a provider, loading from database if needed
   */
  async getAdapter(providerCode: string): Promise<IProviderAdapter> {
    // Check if cache needs refresh
    if (this.shouldRefreshCache()) {
      await this.loadConfigurableAdapters();
    }

    const adapter = this.adapters.get(providerCode);
    if (adapter) {
      return adapter;
    }

    // Try to load this specific provider's config
    const config = await this.loadSingleProviderConfig(providerCode);
    if (config) {
      const newAdapter = new ConfigurableAdapter(config);
      this.adapters.set(providerCode, newAdapter);
      this.configCache.set(providerCode, config);
      return newAdapter;
    }

    throw new NotFoundException(`No adapter found for provider: ${providerCode}`);
  }

  /**
   * Synchronous version for backwards compatibility
   * Use getAdapter() when possible
   */
  getAdapterSync(providerCode: string): IProviderAdapter {
    const adapter = this.adapters.get(providerCode);
    if (!adapter) {
      throw new NotFoundException(`No adapter for provider: ${providerCode}. Make sure provider is configured in database.`);
    }
    return adapter;
  }

  /**
   * Load configuration for a single provider
   */
  private async loadSingleProviderConfig(providerCode: string): Promise<ProviderApiConfig | null> {
    try {
      const providers = await prisma.$queryRaw<any[]>`
        SELECT
          p.code,
          p.name,
          p.api_config,
          COALESCE(
            json_agg(
              json_build_object(
                'code', ct.code,
                'endpoint_config', ct.endpoint_config,
                'input_fields', ct.input_fields
              )
            ) FILTER (WHERE ct.id IS NOT NULL AND ct.endpoint_config IS NOT NULL),
            '[]'
          ) as check_types
        FROM public.provider_catalog p
        LEFT JOIN public.provider_check_types ct ON p.id = ct.provider_id AND ct.is_active = true
        WHERE p.code = ${providerCode} AND p.is_active = true
        GROUP BY p.id, p.code, p.name, p.api_config
      `;

      if (providers.length === 0) {
        return null;
      }

      return this.buildProviderConfig(providers[0]);
    } catch (error) {
      this.logger.error(`Failed to load config for ${providerCode}:`, error);
      return null;
    }
  }

  /**
   * Check if we should refresh the cache
   */
  private shouldRefreshCache(): boolean {
    if (!this.lastCacheRefresh) {
      return true;
    }
    return Date.now() - this.lastCacheRefresh.getTime() > this.cacheRefreshInterval;
  }

  /**
   * Force refresh of all configurations
   */
  async refreshConfigurations(): Promise<void> {
    this.logger.log('Forcing configuration refresh...');
    await this.loadConfigurableAdapters();
  }

  /**
   * Get the API configuration for a provider (for debugging/management)
   */
  getProviderConfig(providerCode: string): ProviderApiConfig | undefined {
    return this.configCache.get(providerCode);
  }

  /**
   * List all available provider codes
   */
  listProviders(): string[] {
    return Array.from(this.adapters.keys());
  }

  /**
   * Check if a provider has an adapter
   */
  hasAdapter(providerCode: string): boolean {
    return this.adapters.has(providerCode);
  }

  /**
   * Get provider statistics
   */
  getStats(): { total: number; static: number; configurable: number; lastRefresh: Date | null } {
    return {
      total: this.adapters.size,
      static: this.staticAdapters.size,
      configurable: this.adapters.size - this.staticAdapters.size,
      lastRefresh: this.lastCacheRefresh,
    };
  }
}
