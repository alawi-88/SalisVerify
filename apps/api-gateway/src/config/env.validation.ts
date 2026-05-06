/**
 * API Gateway — Environment Validation
 */

import { z } from 'zod';
import { validateServiceEnv } from '@salis/shared';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),

  API_GATEWAY_PORT: z.coerce.number().int().positive().default(3000),
  API_VERSION: z.string().default('v1'),

  // All downstream service URLs — optional with localhost defaults for dev.
  // In production these must all be set; the gateway will 502 otherwise.
  WORKFLOW_SERVICE_URL: z.string().url().default('http://localhost:3002'),
  ORCHESTRATOR_URL: z.string().url().default('http://localhost:3003'),
  DECISION_ENGINE_URL: z.string().url().default('http://localhost:3004'),
  IDENTITY_SERVICE_URL: z.string().url().default('http://localhost:3005'),
  FORM_FLOW_SERVICE_URL: z.string().url().default('http://localhost:3006'),
  PROVIDER_GATEWAY_URL: z.string().url().default('http://localhost:3011'),

  CORS_ALLOWED_ORIGINS: z.string().default(''),
});

export const apiGatewayEnv = validateServiceEnv('api-gateway', schema);
export type ApiGatewayEnv = typeof apiGatewayEnv;
