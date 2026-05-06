/**
 * Form Flow Service — Environment Validation
 */

import { z } from 'zod';
import { validateServiceEnv } from '@salis/shared';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),

  FORM_FLOW_SERVICE_PORT: z.coerce.number().int().positive().default(3006),

  // Required — pipeline-executor includes this in every outgoing service call.
  INTERNAL_SERVICE_SECRET: z
    .string({ required_error: 'INTERNAL_SERVICE_SECRET is required for cross-service auth' })
    .min(16),

  ORCHESTRATOR_URL: z.string().url().default('http://localhost:3003'),
  PROVIDER_GATEWAY_URL: z.string().url().default('http://localhost:3011'),
});

export const formFlowEnv = validateServiceEnv('form-flow-service', schema);
export type FormFlowEnv = typeof formFlowEnv;
