/**
 * @salis/database - Environment Configuration
 *
 * Centralized, type-safe environment configuration with fail-fast behavior.
 * If required variables are missing, the application crashes immediately
 * with a clear, human-readable error message.
 */

import { z } from 'zod';
import { config as dotenvConfig } from 'dotenv';
import { resolve } from 'path';

// Load .env from monorepo root (try multiple paths for flexibility)
const envPaths = [
  resolve(process.cwd(), '.env'),
  resolve(process.cwd(), '../.env'),
  resolve(process.cwd(), '../../.env'),
  resolve(process.cwd(), '../../../.env'),
  resolve(__dirname, '../../../../.env'),
];

for (const envPath of envPaths) {
  dotenvConfig({ path: envPath });
}

/**
 * Environment schema with strict validation
 */
const envSchema = z.object({
  // Required - Application must crash if missing
  NODE_ENV: z
    .enum(['development', 'staging', 'production'])
    .default('development'),

  DATABASE_URL: z
    .string({
      required_error: 'DATABASE_URL is required. Example: postgresql://user:pass@localhost:5432/dbname',
    })
    .min(1, 'DATABASE_URL cannot be empty')
    .refine(
      (url) => url.startsWith('postgresql://') || url.startsWith('postgres://'),
      'DATABASE_URL must be a valid PostgreSQL connection string starting with postgresql:// or postgres://'
    )
    .refine(
      (url) => {
        // In production, require SSL mode
        if (process.env.NODE_ENV === 'production') {
          return url.includes('sslmode=require') || url.includes('sslmode=verify');
        }
        return true;
      },
      'DATABASE_URL must include ?sslmode=require (or sslmode=verify-full) in production'
    ),

  // Optional with sensible defaults
  DATABASE_POOL_SIZE: z.coerce
    .number()
    .min(1, 'DATABASE_POOL_SIZE must be at least 1')
    .max(100, 'DATABASE_POOL_SIZE cannot exceed 100')
    .default(5),

  DATABASE_CONNECTION_TIMEOUT: z.coerce
    .number()
    .min(1000, 'DATABASE_CONNECTION_TIMEOUT must be at least 1000ms')
    .default(10000),

  DATABASE_RETRY_ATTEMPTS: z.coerce
    .number()
    .min(1, 'DATABASE_RETRY_ATTEMPTS must be at least 1')
    .max(10, 'DATABASE_RETRY_ATTEMPTS cannot exceed 10')
    .default(5),

  DATABASE_RETRY_DELAY: z.coerce
    .number()
    .min(100, 'DATABASE_RETRY_DELAY must be at least 100ms')
    .default(1000),

  // Logging configuration
  LOG_LEVEL: z
    .enum(['debug', 'info', 'warn', 'error'])
    .default('info'),
});

export type DatabaseConfig = z.infer<typeof envSchema>;

/**
 * Validates environment variables and returns typed configuration.
 * Crashes immediately with clear error message if validation fails.
 */
function validateEnvironment(): DatabaseConfig {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const errors = result.error.errors
      .map((err) => {
        const path = err.path.join('.');
        return `  ❌ ${path}: ${err.message}`;
      })
      .join('\n');

    console.error('\n');
    console.error('╔════════════════════════════════════════════════════════════════╗');
    console.error('║           🚨 FATAL: Environment Validation Failed              ║');
    console.error('╚════════════════════════════════════════════════════════════════╝');
    console.error('\nThe following environment variables are missing or invalid:\n');
    console.error(errors);
    console.error('\n📖 See docs/DATABASE_SETUP.md for configuration guide.');
    console.error('📁 Ensure .env file exists in the monorepo root.\n');
    console.error('Example .env:');
    console.error('  DATABASE_URL=postgresql://salis:salis_dev_password@localhost:5432/salis_dev');
    console.error('  NODE_ENV=development');
    console.error('\n');

    process.exit(1);
  }

  return result.data;
}

/**
 * Validated and typed environment configuration.
 * Accessing this will trigger validation on first import.
 */
export const databaseConfig = validateEnvironment();

/**
 * Helper to check if running in production
 */
export const isProduction = databaseConfig.NODE_ENV === 'production';

/**
 * Helper to check if running in development
 */
export const isDevelopment = databaseConfig.NODE_ENV === 'development';
