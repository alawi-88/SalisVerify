/**
 * Orchestrator Engine — Environment Validation
 *
 * Fail-fast validation of env vars. Called during bootstrap in `main.ts`.
 */

import { z } from 'zod';
import { validateServiceEnv } from '@salis/shared';

const isProduction = process.env.NODE_ENV === 'production';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),

  ORCHESTRATOR_ENGINE_PORT: z.coerce.number().int().positive().default(3003),

  // Required — InternalServiceGuard requires it on every outgoing call.
  INTERNAL_SERVICE_SECRET: z
    .string({ required_error: 'INTERNAL_SERVICE_SECRET is required for cross-service auth' })
    .min(16),

  PROVIDER_GATEWAY_URL: z.string().url().default('http://localhost:3011'),
  DECISION_ENGINE_URL: z.string().url().default('http://localhost:3004'),

  // Encryption master key — required in production, optional in dev.
  // PiiEncryptionService logs a warning + stores plaintext JSON if missing.
  // We upgrade that to a fail-fast in production.
  ENCRYPTION_MASTER_KEY: isProduction
    ? z.string({ required_error: 'ENCRYPTION_MASTER_KEY is required in production' }).min(32)
    : z.string().optional(),
});

export const orchestratorEnv = validateServiceEnv('orchestrator-engine', schema);
export type OrchestratorEnv = typeof orchestratorEnv;
