/**
 * Workflow Service — Environment Validation
 */

import { z } from 'zod';
import { validateServiceEnv } from '@salis/shared';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  WORKFLOW_SERVICE_PORT: z.coerce.number().int().positive().default(3002),
});

export const workflowEnv = validateServiceEnv('workflow-service', schema);
export type WorkflowEnv = typeof workflowEnv;
