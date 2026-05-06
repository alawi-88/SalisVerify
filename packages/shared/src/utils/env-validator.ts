import type { z } from 'zod';

/**
 * Validates a service's environment variables against a Zod schema.
 *
 * On success, returns the parsed/typed config.
 * On failure, prints a readable error box and throws (caller should let the
 * process exit so the bad deploy doesn't replace a healthy one).
 *
 * Mirror the pattern used in `packages/database/src/config.ts` so every
 * service has identical startup ergonomics.
 *
 * @example
 *   const envSchema = z.object({ JWT_SECRET: z.string().min(32) });
 *   export const env = validateServiceEnv('identity-service', envSchema);
 */
export function validateServiceEnv<T extends z.ZodTypeAny>(
  serviceName: string,
  schema: T,
): z.infer<T> {
  const result = schema.safeParse(process.env);

  if (!result.success) {
    const errors = result.error.errors
      .map((err) => `  ❌ ${err.path.join('.') || '<root>'}: ${err.message}`)
      .join('\n');

    console.error('\n');
    console.error(
      '╔════════════════════════════════════════════════════════════════╗',
    );
    console.error(
      `║   🚨 FATAL: [${serviceName}] environment validation failed`.padEnd(
        64,
      ) + '║',
    );
    console.error(
      '╚════════════════════════════════════════════════════════════════╝',
    );
    console.error('\nInvalid or missing environment variables:\n');
    console.error(errors);
    console.error('\nSee the service README / CLAUDE.md for required env vars.\n');

    throw new Error(
      `[${serviceName}] environment validation failed: ${result.error.errors
        .map((e) => e.path.join('.'))
        .join(', ')}`,
    );
  }

  return result.data;
}
