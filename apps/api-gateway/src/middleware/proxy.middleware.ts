import { Injectable, NestMiddleware } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { createProxyMiddleware, Options, fixRequestBody } from 'http-proxy-middleware';

// Service URLs - configurable via environment
const SERVICES = {
  workflowService: process.env.WORKFLOW_SERVICE_URL || 'http://localhost:3002',
  orchestrator: process.env.ORCHESTRATOR_URL || 'http://localhost:3003',
  decisionEngine: process.env.DECISION_ENGINE_URL || 'http://localhost:3004',
  providerGateway: process.env.PROVIDER_GATEWAY_URL || 'http://localhost:3011',
  identityService: process.env.IDENTITY_SERVICE_URL || 'http://localhost:3005',
  formFlowService: process.env.FORM_FLOW_SERVICE_URL || 'http://localhost:3006',
};

// Create proxy with custom options
function createProxy(target: string, pathRewrite?: Record<string, string>): ReturnType<typeof createProxyMiddleware> {
  const logger = new Logger('ProxyMiddleware');

  const options: Options = {
    target,
    changeOrigin: true,
    pathRewrite,
    proxyTimeout: 30000,
    timeout: 30000,
    on: {
      proxyReq: (proxyReq, req: Request) => {
        // Forward tenant header
        const tenantId = req.headers['x-tenant-id'];
        if (tenantId) {
          proxyReq.setHeader('x-tenant-id', tenantId as string);
        }

        // Forward authorization
        const auth = req.headers['authorization'];
        if (auth) {
          proxyReq.setHeader('authorization', auth);
        }

        // Forward user identity headers (for audit trails: notes, overrides)
        const userId = req.headers['x-user-id'];
        if (userId) {
          proxyReq.setHeader('x-user-id', userId as string);
        }
        const userName = req.headers['x-user-name'];
        if (userName) {
          proxyReq.setHeader('x-user-name', userName as string);
        }

        // Fix request body for JSON requests (not multipart - those need raw streaming)
        const contentType = req.headers['content-type'] || '';
        if (!contentType.includes('multipart/form-data')) {
          fixRequestBody(proxyReq, req);
        }

        logger.debug(`Proxying ${req.method} ${req.url} -> ${target}${req.url}`);
      },
      proxyRes: (proxyRes, req: Request) => {
        // Strip CORS headers from downstream services — the API gateway
        // handles CORS centrally via app.enableCors() in main.ts.
        // Without this, downstream services' default Access-Control-Allow-Origin: *
        // leaks through and breaks credentialed requests.
        delete proxyRes.headers['access-control-allow-origin'];
        delete proxyRes.headers['access-control-allow-credentials'];
        delete proxyRes.headers['access-control-allow-methods'];
        delete proxyRes.headers['access-control-allow-headers'];
        delete proxyRes.headers['access-control-expose-headers'];
        delete proxyRes.headers['access-control-max-age'];

        logger.debug(`Proxy response: ${proxyRes.statusCode} for ${req.method} ${req.url}`);
      },
      error: (err, req: Request, res: Response) => {
        logger.error(`Proxy error for ${req.method} ${req.url}: ${err.message}`);
        if (!res.headersSent) {
          res.status(502).json({
            statusCode: 502,
            message: 'Service temporarily unavailable',
            error: 'Bad Gateway',
          });
        }
      },
    },
  };

  return createProxyMiddleware(options);
}

// Workflow Service proxy (workflows, rules, fields)
@Injectable()
export class WorkflowServiceProxyMiddleware implements NestMiddleware {
  private logger = new Logger('WorkflowServiceProxy');
  private proxy = createProxy(SERVICES.workflowService);

  use(req: Request, res: Response, next: NextFunction) {
    const fullPath = req.originalUrl || req.url;

    // Skip /workflows/:slug/verify - handled by WorkflowVerifyController
    // Match pattern: /api/v1/workflows/<slug>/verify at the end
    if (req.method === 'POST' && /\/workflows\/[^\/]+\/verify$/.test(fullPath)) {
      this.logger.debug(`Skipping proxy for verify endpoint: ${fullPath}`);
      return next();
    }

    this.logger.debug(`Proxying ${req.method} ${fullPath} -> workflow-service`);
    this.proxy(req, res, next);
  }
}

// Orchestrator proxy (verifications)
@Injectable()
export class OrchestratorProxyMiddleware implements NestMiddleware {
  private proxy = createProxy(SERVICES.orchestrator, {
    '^/api/v1/verifications': '/api/v1/orchestrator/verifications',
  });

  use(req: Request, res: Response, next: NextFunction) {
    this.proxy(req, res, next);
  }
}

// Decision Engine proxy (direct access if needed)
@Injectable()
export class DecisionEngineProxyMiddleware implements NestMiddleware {
  private proxy = createProxy(SERVICES.decisionEngine);

  use(req: Request, res: Response, next: NextFunction) {
    this.proxy(req, res, next);
  }
}

// Provider Gateway proxy (providers catalog)
@Injectable()
export class ProviderGatewayProxyMiddleware implements NestMiddleware {
  private proxy = createProxy(SERVICES.providerGateway);

  use(req: Request, res: Response, next: NextFunction) {
    this.proxy(req, res, next);
  }
}

// Identity Service proxy (authentication)
@Injectable()
export class IdentityServiceProxyMiddleware implements NestMiddleware {
  private logger = new Logger('IdentityServiceProxy');
  private proxy = createProxy(SERVICES.identityService);

  use(req: Request, res: Response, next: NextFunction) {
    this.logger.debug(`Proxying ${req.method} ${req.url} -> identity-service`);
    this.proxy(req, res, next);
  }
}

// Form Flow Service proxy (form flows - separate from forms)
@Injectable()
export class FormFlowServiceProxyMiddleware implements NestMiddleware {
  private logger = new Logger('FormFlowServiceProxy');
  private proxy = createProxy(SERVICES.formFlowService);

  use(req: Request, res: Response, next: NextFunction) {
    this.logger.debug(`Proxying ${req.method} ${req.url} -> form-flow-service`);
    this.proxy(req, res, next);
  }
}
