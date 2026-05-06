/**
 * Provider Gateway — Environment Validation
 *
 * Fail-fast validation of env vars. Called during bootstrap in `main.ts`.
 *
 * Policy: mark a var REQUIRED only if the service crashes today without it.
 */

import { z } from 'zod';
import { validateServiceEnv } from '@salis/shared';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),

  PROVIDER_GATEWAY_PORT: z.coerce.number().int().positive().default(3011),

  // Required — AdminGuard (guards/admin.guard.ts) throws if missing.
  JWT_SECRET: z
    .string({ required_error: 'JWT_SECRET is required (AdminGuard validates admin tokens)' })
    .min(32),

  // Required — InternalServiceGuard validates requests from orchestrator/form-flow.
  INTERNAL_SERVICE_SECRET: z
    .string({ required_error: 'INTERNAL_SERVICE_SECRET is required for cross-service auth' })
    .min(16),

  // Vault config — optional with dev-mode defaults. In production, real values
  // must be set; the service will return ServiceUnavailableException on BYOK
  // calls if Vault is unreachable, which is the desired failure mode.
  VAULT_ADDR: z.string().url().default('http://localhost:8200'),
  VAULT_TOKEN: z.string().default('dev-token'),

  // Platform secrets — optional in dev (derived from DATABASE_URL), required in prod.
  PLATFORM_SECRET_KEY: z.string().optional(),
});

export const providerGatewayEnv = validateServiceEnv('provider-gateway', schema);
export type ProviderGatewayEnv = typeof providerGatewayEnv;
