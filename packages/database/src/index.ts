/**
 * @salis/database
 *
 * Database package providing:
 * - Hardened Prisma client with retry logic
 * - Multi-tenant schema isolation
 * - Environment configuration validation
 * - Health checks and graceful shutdown
 */

// Import configuration first to validate environment on module load
import { AsyncLocalStorage } from 'async_hooks';
import { databaseConfig, isProduction, isDevelopment } from './config';
import {
  getClient,
  getClientSync,
  healthCheck,
  ensureConnected,
  disconnect,
  isConnectionHealthy,
  executeWithReconnect,
} from './client';
import { PrismaClient } from '@prisma/client';

// Re-export configuration
export { databaseConfig, isProduction, isDevelopment } from './config';
export type { DatabaseConfig } from './config';

// Re-export client utilities
export {
  getClient,
  getClientSync,
  healthCheck,
  ensureConnected,
  disconnect,
  isConnectionHealthy,
  executeWithReconnect,
} from './client';

// Re-export Prisma error handling utilities
export {
  isPrismaError,
  isUniqueConstraintError,
  isForeignKeyError,
  isNotFoundError,
  getPrismaErrorMessage,
  PrismaErrorCode,
} from './errors';

// Re-export Prisma types for convenience
export * from '@prisma/client';

// ============================================================================
// Multi-Tenant Context Management (AsyncLocalStorage-scoped)
// ============================================================================

/**
 * Per-request tenant context. AsyncLocalStorage isolates this state per
 * async chain so concurrent requests don't clobber each other's tenant ID.
 *
 * Note: This provides correct *application-layer* tenant tracking. The
 * underlying PostgreSQL `search_path` is still a connection-level setting,
 * so callers whose work may interleave across connections should pin work
 * to a single connection via `$transaction` (see verification.service.ts
 * for a reference).
 */
interface TenantContextStore {
  tenantId: string;
  depth: number;
}

const tenantContextStorage = new AsyncLocalStorage<TenantContextStore>();

/**
 * Sets the PostgreSQL search_path to the tenant's schema.
 * Exposed for advanced cases; prefer `withTenantContext`.
 */
export async function setTenantContext(tenantId: string): Promise<void> {
  const client = await getClient();
  const schemaName = `tenant_${tenantId.replace(/-/g, '_')}`;
  await client.$executeRawUnsafe(`SET search_path TO "${schemaName}", public`);
}

/**
 * Resets the PostgreSQL search_path to public schema only.
 */
export async function resetTenantContext(): Promise<void> {
  const client = await getClient();
  await client.$executeRawUnsafe(`SET search_path TO public`);
}

/**
 * Executes a callback within a specific tenant's schema context.
 * Each caller sees its own tenant context thanks to AsyncLocalStorage —
 * concurrent requests won't leak tenants into each other.
 *
 * Nesting: re-entry with the same tenant is a no-op. Re-entry with a
 * different tenant throws to prevent accidental cross-tenant access.
 *
 * @param tenantId - The tenant's UUID
 * @param callback - Async function to execute within tenant context
 * @returns The result of the callback
 *
 * @example
 * const users = await withTenantContext('tenant-uuid', async () => {
 *   return await prisma.users.findMany();
 * });
 */
export async function withTenantContext<T>(
  tenantId: string,
  callback: () => Promise<T>,
): Promise<T> {
  const existing = tenantContextStorage.getStore();

  // Same tenant re-entry: just bump depth and run.
  if (existing && existing.tenantId === tenantId) {
    existing.depth++;
    try {
      return await callback();
    } finally {
      existing.depth--;
    }
  }

  // Different tenant re-entry: programming error, not supported.
  if (existing && existing.tenantId !== tenantId) {
    throw new Error(
      `Cannot switch tenant context from ${existing.tenantId} to ${tenantId} in nested call. ` +
        `This is a programming error — ensure each request uses a single tenant context.`,
    );
  }

  // Top-level: establish a fresh async-scoped context.
  const store: TenantContextStore = { tenantId, depth: 1 };
  return tenantContextStorage.run(store, async () => {
    try {
      await setTenantContext(tenantId);
    } catch (error) {
      throw error;
    }

    try {
      return await callback();
    } finally {
      // Reset search_path on the way out. Best-effort — if the connection
      // is already dead, next getClient() call will reconnect.
      try {
        await resetTenantContext();
      } catch {
        /* swallow */
      }
    }
  });
}

/**
 * Gets the current tenant ID for this async chain. Null if not within
 * a `withTenantContext` scope.
 */
export function getCurrentTenantId(): string | null {
  return tenantContextStorage.getStore()?.tenantId ?? null;
}

/**
 * Checks if the current async chain is inside a `withTenantContext` scope.
 */
export function isInTenantContext(): boolean {
  return tenantContextStorage.getStore() !== undefined;
}

// ============================================================================
// Backward Compatibility Layer
// ============================================================================

// Auto-connect on module load so the prisma Proxy works for services
// that don't explicitly call ensureConnected() (e.g., provider-gateway).
// This populates the singleton that getClientSync() reads.
getClient().catch((error) => {
  console.error('Failed to auto-connect database on module load:', error);
});

/**
 * Legacy prisma client export.
 * Delegates to the singleton via getClientSync(). If the connection dies and
 * is re-established by executeWithReconnect/reconnect, this proxy automatically
 * picks up the fresh client on the next access.
 *
 * @deprecated Use getClient() for async access or getClientSync() if already connected
 */
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    try {
      const instance = getClientSync();
      return (instance as any)[prop];
    } catch {
      throw new Error(
        'Database not yet connected. Either:\n' +
        '1. Use await getClient() for async access\n' +
        '2. Call await ensureConnected() during service startup\n' +
        '3. Wait for database initialization to complete'
      );
    }
  },
});

/**
 * Alias for backward compatibility
 * @deprecated Use getClient() instead
 */
export const db = prisma;
