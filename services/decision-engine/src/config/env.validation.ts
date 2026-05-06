/**
 * Decision Engine — Environment Validation
 */

import { z } from 'zod';
import { validateServiceEnv } from '@salis/shared';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  DECISION_ENGINE_PORT: z.coerce.number().int().positive().default(3004),
});

export const decisionEnv = validateServiceEnv('decision-engine', schema);
export type DecisionEnv = typeof decisionEnv;
