import { Module } from '@nestjs/common';
import { AdapterFactory } from './adapters/adapter-factory';
import { VaultCredentialService } from './services/vault-credential.service';
import { ProviderGatewayService } from './services/provider-gateway.service';
import { ProviderCatalogService } from './services/provider-catalog.service';
import { ProviderConfigService } from './services/provider-config.service';
import { TenantProviderService } from './services/tenant-provider.service';
import { PlatformSecretsService } from './services/platform-secrets.service';
import { DocumentParserService } from './services/document-parser.service';
import { YamlLoaderService } from './services/yaml-loader.service';
import { AdminTenantService } from './services/admin-tenant.service';
import { AdminAuthService } from './services/admin-auth.service';
import { AdminTokenBlacklistService } from './services/token-blacklist.service';
import { AdminStatsService } from './services/admin-stats.service';
import { AdminAuditService } from './services/admin-audit.service';
import { ProvidersController } from './controllers/providers.controller';
import { ProviderConfigController } from './controllers/provider-config.controller';
import { TenantProvidersController } from './controllers/tenant-providers.controller';
import { InternalController } from './controllers/internal.controller';
import { PlatformSecretsController } from './controllers/platform-secrets.controller';
import { DocumentParserController } from './controllers/document-parser.controller';
import { AdminTenantController } from './controllers/admin-tenant.controller';
import { AdminAuthController } from './controllers/admin-auth.controller';
import { AdminStatsController } from './controllers/admin-stats.controller';
import { AdminAuditController } from './controllers/admin-audit.controller';
import { HealthController } from './health.controller';

@Module({
  controllers: [
    ProvidersController,
    ProviderConfigController,
    TenantProvidersController,
    InternalController,
    PlatformSecretsController,
    DocumentParserController,
    AdminTenantController,
    AdminAuthController,
    AdminStatsController,
    AdminAuditController,
    HealthController,
  ],
  providers: [
    AdapterFactory,
    VaultCredentialService,
    ProviderGatewayService,
    ProviderCatalogService,
    ProviderConfigService,
    TenantProviderService,
    PlatformSecretsService,
    DocumentParserService,
    YamlLoaderService,
    AdminTenantService,
    AdminAuthService,
    AdminTokenBlacklistService,
    AdminStatsService,
    AdminAuditService,
  ],
  exports: [
    ProviderGatewayService,
    ProviderCatalogService,
    ProviderConfigService,
    TenantProviderService,
    PlatformSecretsService,
    DocumentParserService,
    YamlLoaderService,
  ],
})
export class ProviderGatewayModule {}
