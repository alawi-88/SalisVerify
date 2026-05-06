import { Module, NestModule, MiddlewareConsumer, RequestMethod } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { TenantMiddleware } from './middleware/tenant.middleware';
import { LoginRateLimitMiddleware } from './middleware/login-rate-limit.middleware';
import {
  WorkflowServiceProxyMiddleware,
  OrchestratorProxyMiddleware,
  ProviderGatewayProxyMiddleware,
  IdentityServiceProxyMiddleware,
  FormFlowServiceProxyMiddleware,
} from './middleware/proxy.middleware';
import { HealthController } from './routes/health.controller';
import { VerifyController, WorkflowVerifyController } from './controllers/verify.controller';
import { WorkflowTestController } from './controllers/workflow-test.controller';
import { ApiKeysController } from './controllers/api-keys.controller';
import { ApplyController } from './controllers/apply.controller';
import { FormController } from './controllers/form.controller';
import { ApiKeyService } from './services/api-key.service';
import { ApiKeyGuard } from './guards/api-key.guard';

@Module({
  imports: [
    // Global rate limiting: 100 requests per 60 seconds (default for authenticated endpoints)
    // Public endpoints (ApplyController, FormController) override with stricter limits via @Throttle decorator
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
  ],
  controllers: [HealthController, VerifyController, WorkflowVerifyController, WorkflowTestController, ApiKeysController, ApplyController, FormController],
  providers: [
    ApiKeyService,
    ApiKeyGuard,
    // Enable throttler guard globally
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Apply tenant middleware to dashboard routes (not verify/apply/public/f endpoints which are public)
    consumer
      .apply(TenantMiddleware)
      .exclude(
        'health',
        'verify',
        { path: 'verify/(.*)', method: RequestMethod.ALL },
        { path: 'workflows/*/verify', method: RequestMethod.POST },
        { path: 'workflows/public/(.*)', method: RequestMethod.ALL },
        { path: 'forms/public/(.*)', method: RequestMethod.ALL },
        { path: 'apply/(.*)', method: RequestMethod.ALL },
        { path: 'f/(.*)', method: RequestMethod.ALL },
        { path: 'form-flows/public/(.*)', method: RequestMethod.ALL },
        { path: 'tenants/by-slug/(.*)', method: RequestMethod.GET },
        { path: 'tenants/(.*)/exists', method: RequestMethod.GET }
      )
      .forRoutes('*');

    // Proxy /workflows, /rules, /fields to Workflow Service
    // Note: /workflows/:slug/verify is handled by WorkflowVerifyController, not proxied
    // We explicitly list the routes that should be proxied, excluding verify patterns
    consumer
      .apply(WorkflowServiceProxyMiddleware)
      .forRoutes(
        { path: 'rules', method: RequestMethod.ALL },
        { path: 'rules/*', method: RequestMethod.ALL },
        { path: 'fields', method: RequestMethod.ALL },
        { path: 'fields/*', method: RequestMethod.ALL }
      );

    // For workflows, proxy only specific CRUD operations
    // WorkflowVerifyController handles POST /workflows/:slug/verify
    consumer
      .apply(WorkflowServiceProxyMiddleware)
      .forRoutes(
        { path: 'workflows', method: RequestMethod.GET },
        { path: 'workflows', method: RequestMethod.POST },
        { path: 'workflows/default', method: RequestMethod.GET },
        { path: 'workflows/public/by-slug/:slug', method: RequestMethod.GET },
        { path: 'workflows/:id', method: RequestMethod.GET },
        { path: 'workflows/:id', method: RequestMethod.PUT },
        { path: 'workflows/:id', method: RequestMethod.PATCH },
        { path: 'workflows/:id', method: RequestMethod.DELETE },
        { path: 'workflows/:id/activate', method: RequestMethod.POST },
        { path: 'workflows/:id/archive', method: RequestMethod.POST }
      );

    // Proxy /forms to Workflow Service
    // FormController handles public /f/:slug endpoints
    consumer
      .apply(WorkflowServiceProxyMiddleware)
      .forRoutes(
        { path: 'forms', method: RequestMethod.GET },
        { path: 'forms', method: RequestMethod.POST },
        { path: 'forms/by-slug/:slug', method: RequestMethod.GET },
        { path: 'forms/public/by-slug/:slug', method: RequestMethod.GET },
        { path: 'forms/available-fields', method: RequestMethod.POST },
        { path: 'forms/:id', method: RequestMethod.GET },
        { path: 'forms/:id', method: RequestMethod.PUT },
        { path: 'forms/:id', method: RequestMethod.DELETE },
        { path: 'forms/:id/publish', method: RequestMethod.POST },
        { path: 'forms/:id/unpublish', method: RequestMethod.POST },
        { path: 'forms/:id/archive', method: RequestMethod.POST },
        { path: 'forms/:id/duplicate', method: RequestMethod.POST }
      );

    // Note: POST /workflows/:slug/verify is NOT proxied - handled by WorkflowVerifyController

    // Proxy /verifications, /orchestrator/* to Orchestrator
    consumer
      .apply(OrchestratorProxyMiddleware)
      .forRoutes(
        { path: 'verifications', method: RequestMethod.ALL },
        { path: 'verifications/*', method: RequestMethod.ALL },
        { path: 'orchestrator/verifications', method: RequestMethod.ALL },
        { path: 'orchestrator/verifications/*', method: RequestMethod.ALL },
        { path: 'orchestrator/webhooks', method: RequestMethod.ALL },
        { path: 'orchestrator/webhooks/*', method: RequestMethod.ALL },
        { path: 'orchestrator/execute', method: RequestMethod.POST },
        { path: 'orchestrator/execute-v2', method: RequestMethod.POST },
        { path: 'orchestrator/execute-by-slug', method: RequestMethod.POST },
        { path: 'orchestrator/test', method: RequestMethod.POST }
      );

    // Proxy /providers, /tenant/providers, /admin/providers, /admin/secrets, /admin/documentation, /admin/tenants to Provider Gateway
    consumer
      .apply(ProviderGatewayProxyMiddleware)
      .forRoutes(
        { path: 'providers', method: RequestMethod.ALL },
        { path: 'providers/*', method: RequestMethod.ALL },
        { path: 'tenant/providers', method: RequestMethod.ALL },
        { path: 'tenant/providers/*', method: RequestMethod.ALL },
        { path: 'admin/providers', method: RequestMethod.ALL },
        { path: 'admin/providers/*', method: RequestMethod.ALL },
        { path: 'admin/secrets', method: RequestMethod.ALL },
        { path: 'admin/secrets/*', method: RequestMethod.ALL },
        { path: 'admin/documentation', method: RequestMethod.ALL },
        { path: 'admin/documentation/*', method: RequestMethod.ALL },
        { path: 'admin/tenants', method: RequestMethod.ALL },
        { path: 'admin/tenants/*', method: RequestMethod.ALL },
        { path: 'admin/auth', method: RequestMethod.ALL },
        { path: 'admin/auth/*', method: RequestMethod.ALL },
        { path: 'admin/stats', method: RequestMethod.ALL },
        { path: 'admin/stats/*', method: RequestMethod.ALL },
        { path: 'admin/audit', method: RequestMethod.ALL },
        { path: 'admin/audit/*', method: RequestMethod.ALL }
      );

    // Rate limit login attempts (5 per 15 min per IP+tenant)
    consumer
      .apply(LoginRateLimitMiddleware)
      .forRoutes({ path: 'auth/login', method: RequestMethod.POST });

    // Proxy /auth to Identity Service (authentication)
    consumer
      .apply(IdentityServiceProxyMiddleware)
      .forRoutes(
        { path: 'auth', method: RequestMethod.ALL },
        { path: 'auth/*', method: RequestMethod.ALL }
      );

    // Proxy /tenants to Workflow Service (tenant lookup is public)
    consumer
      .apply(WorkflowServiceProxyMiddleware)
      .forRoutes(
        { path: 'tenants/by-slug/:slug', method: RequestMethod.GET },
        { path: 'tenants/:id/exists', method: RequestMethod.GET }
      );

    // Proxy /form-flows to Form Flow Service (separate from forms)
    consumer
      .apply(FormFlowServiceProxyMiddleware)
      .forRoutes(
        { path: 'form-flows', method: RequestMethod.GET },
        { path: 'form-flows', method: RequestMethod.POST },
        { path: 'form-flows/public/by-slug/:slug', method: RequestMethod.GET },
        { path: 'form-flows/:id', method: RequestMethod.GET },
        { path: 'form-flows/:id', method: RequestMethod.PUT },
        { path: 'form-flows/:id', method: RequestMethod.DELETE },
        { path: 'form-flows/:id/publish', method: RequestMethod.POST },
        { path: 'form-flows/:id/unpublish', method: RequestMethod.POST },
        { path: 'form-flows/:id/duplicate', method: RequestMethod.POST },
        { path: 'form-flows/:id/submissions', method: RequestMethod.GET },
        { path: 'form-flows/:id/submissions', method: RequestMethod.POST },
        { path: 'form-flows/submissions/all', method: RequestMethod.GET },
        { path: 'form-flows/submissions/:submissionId', method: RequestMethod.GET },
        { path: 'form-flows/submissions/:submissionId/sections/:sectionId', method: RequestMethod.POST }
      );
  }
}
