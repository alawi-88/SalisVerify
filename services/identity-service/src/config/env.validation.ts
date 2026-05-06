/**
 * Identity Service — Environment Validation
 *
 * Fail-fast validation of the env vars this service depends on.
 * Called during bootstrap in `main.ts` before the Nest app is created.
 *
 * Policy: mark a var REQUIRED only if the service crashes today without it
 * (no `|| 'default'` fallback in the code). Everything else stays optional.
 */

import { z } from 'zod';
import { validateServiceEnv } from '@salis/shared';

const isProduction = process.env.NODE_ENV === 'production';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),

  IDENTITY_SERVICE_PORT: z.coerce.number().int().positive().default(3005),

  // Required — used without fallback in identity.module.ts (JwtModule.register)
  // and guards/jwt.strategy.ts. Missing = startup crash anyway.
  JWT_SECRET: z
    .string({ required_error: 'JWT_SECRET is required (identity-service uses it on every request)' })
    .min(32, 'JWT_SECRET must be at least 32 characters for HS256'),

  JWT_EXPIRES_IN: z.string().default('1h'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

  // Token blacklist backing store. Defaults to local Redis in dev.
  REDIS_URL: z.string().default('redis://localhost:6379'),

  // Optional integrations — domain provisioning is best-effort.
  VERCEL_TOKEN: z.string().optional(),
  VERCEL_CUSTOMER_DASHBOARD_PROJECT_ID: z.string().optional(),
  BASE_DOMAIN: z.string().default('salisverify.com'),
}).superRefine((env, ctx) => {
  // In production, warn (not fail) if Vercel integration is missing — tenant
  // creation works without it, just no auto-subdomain provisioning.
  if (isProduction && !env.VERCEL_TOKEN) {
    console.warn(
      '[identity-service] VERCEL_TOKEN not set — tenant domain auto-provisioning disabled',
    );
  }
});

export const identityEnv = validateServiceEnv('identity-service', schema);
export type IdentityEnv = typeof identityEnv;
