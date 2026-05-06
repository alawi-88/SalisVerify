/**
 * @salis/database - Hardened Prisma Client
 *
 * Provides a resilient database client with:
 * - Exponential backoff retry on connection failure
 * - Connection validation before returning client
 * - Health check method for service startup
 * - Graceful shutdown handling
 */

import { PrismaClient, Prisma } from '@prisma/client';
import { databaseConfig, isDevelopment } from './config';

// Singleton instance
let prismaInstance: PrismaClient | null = null;
let isConnected = false;
let connectionPromise: Promise<PrismaClient> | null = null;

/**
 * Detects Prisma/Neon connection errors that indicate a dead connection.
 * These occur when Neon serverless Postgres drops idle connections (~5 min).
 */
function isConnectionError(error: unknown): boolean {
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    if (
      msg.includes('connection') ||
      msg.includes('econnrefused') ||
      msg.includes('socket hang up') ||
      msg.includes('terminated') ||
      msg.includes('econnreset') ||
      msg.includes('epipe')
    ) {
      return true;
    }
  }
  // Prisma-specific error codes
  const code = (error as any)?.code;
  if (code === 'P1001' || code === 'P1008' || code === 'P1017') {
    return true;
  }
  return false;
}

/**
 * Sleep utility for retry delays
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Slow query threshold in milliseconds. Queries slower than this are logged.
 * Configurable via DATABASE_SLOW_QUERY_THRESHOLD env var (default 1000ms).
 */
const SLOW_QUERY_THRESHOLD_MS = Number(
  process.env.DATABASE_SLOW_QUERY_THRESHOLD || 1000,
);

/**
 * Prisma log configuration based on environment.
 * Uses event-based logging so we can attach custom slow-query detection.
 */
function getLogConfig(): Prisma.LogDefinition[] {
  const base: Prisma.LogDefinition[] = [
    { emit: 'stdout', level: 'error' },
    { emit: 'event', level: 'query' },
  ];
  if (isDevelopment) {
    base.push({ emit: 'stdout', level: 'warn' });
  }
  return base;
}

/**
 * Creates a new Prisma client instance with proper configuration.
 * Attaches a query event listener to log slow queries (>SLOW_QUERY_THRESHOLD_MS).
 */
function createPrismaClient(): PrismaClient {
  const client = new PrismaClient({
    datasources: {
      db: {
        url: databaseConfig.DATABASE_URL,
      },
    },
    log: getLogConfig(),
  });

  // Slow query detection — only logs queries exceeding the threshold.
  // Prisma's query event fires for every SQL statement with duration in ms.
  // @ts-expect-error — $on('query', ...) is typed only when 'query' is in log levels
  client.$on('query', (e: Prisma.QueryEvent) => {
    if (e.duration >= SLOW_QUERY_THRESHOLD_MS) {
      console.warn(
        `[prisma] Slow query (${e.duration}ms): ${e.query}` +
          (e.params ? ` params=${e.params}` : ''),
      );
    }
  });

  return client;
}

/**
 * Attempts to connect to the database with exponential backoff retry
 */
async function connectWithRetry(): Promise<PrismaClient> {
  const client = createPrismaClient();
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= databaseConfig.DATABASE_RETRY_ATTEMPTS; attempt++) {
    try {
      // Attempt connection
      await client.$connect();

      // Validate connection with a simple query
      await client.$queryRaw`SELECT 1 as health_check`;

      console.log(`✅ Database connected successfully (attempt ${attempt}/${databaseConfig.DATABASE_RETRY_ATTEMPTS})`);
      return client;
    } catch (error) {
      lastError = error as Error;

      // Calculate delay with exponential backoff: 1s, 2s, 4s, 8s, 16s...
      const delay = databaseConfig.DATABASE_RETRY_DELAY * Math.pow(2, attempt - 1);

      if (attempt < databaseConfig.DATABASE_RETRY_ATTEMPTS) {
        console.warn(
          `⚠️  Database connection attempt ${attempt}/${databaseConfig.DATABASE_RETRY_ATTEMPTS} failed. ` +
          `Retrying in ${delay}ms...`
        );
        console.warn(`   Error: ${lastError.message}`);
        await sleep(delay);
      }
    }
  }

  // All retries exhausted
  console.error('\n');
  console.error('╔════════════════════════════════════════════════════════════════╗');
  console.error('║      ❌ FATAL: Database Connection Failed After All Retries    ║');
  console.error('╚════════════════════════════════════════════════════════════════╝');
  console.error(`\nAttempted ${databaseConfig.DATABASE_RETRY_ATTEMPTS} times with exponential backoff.`);
  console.error(`Last error: ${lastError?.message}`);
  console.error('\nTroubleshooting steps:');
  console.error('  1. Verify PostgreSQL is running: docker ps | grep postgres');
  console.error('  2. Check DATABASE_URL in .env matches your database config');
  console.error('  3. Ensure database exists and is accessible');
  console.error('  4. Check network connectivity to database host');
  console.error('\n');

  throw lastError;
}

/**
 * Gets the Prisma client instance, creating and connecting if necessary.
 * Uses singleton pattern with connection pooling.
 */
export async function getClient(): Promise<PrismaClient> {
  // Return existing connected client
  if (prismaInstance && isConnected) {
    return prismaInstance;
  }

  // If connection is in progress, wait for it
  if (connectionPromise) {
    return connectionPromise;
  }

  // Start new connection attempt
  connectionPromise = connectWithRetry()
    .then((client) => {
      prismaInstance = client;
      isConnected = true;
      connectionPromise = null;
      return client;
    })
    .catch((error) => {
      connectionPromise = null;
      throw error;
    });

  return connectionPromise;
}

/**
 * Resets connection state and reconnects.
 * Called when a query fails due to a dead Neon connection.
 */
async function reconnect(): Promise<PrismaClient> {
  console.warn('🔄 Database connection lost. Reconnecting...');
  if (prismaInstance) {
    try {
      await prismaInstance.$disconnect();
    } catch {
      // Ignore disconnect errors on a dead connection
    }
  }
  prismaInstance = null;
  isConnected = false;
  connectionPromise = null;
  return getClient();
}

/**
 * Executes a database operation with automatic reconnection on connection errors.
 * If the operation fails due to a dead connection (common with Neon serverless),
 * it reconnects and retries once.
 */
export async function executeWithReconnect<T>(
  fn: (client: PrismaClient) => Promise<T>,
): Promise<T> {
  const client = await getClient();
  try {
    return await fn(client);
  } catch (error) {
    if (isConnectionError(error)) {
      console.warn(`🔄 Connection error detected: ${(error as Error).message}. Attempting reconnect...`);
      const freshClient = await reconnect();
      return fn(freshClient);
    }
    throw error;
  }
}

/**
 * Synchronously returns the Prisma client if already connected.
 * Throws if not connected - use getClient() for async connection.
 *
 * @deprecated Prefer getClient() for proper async handling
 */
export function getClientSync(): PrismaClient {
  if (!prismaInstance || !isConnected) {
    throw new Error(
      'Database not connected. Use await getClient() for async connection, ' +
      'or call await ensureConnected() during service startup.'
    );
  }
  return prismaInstance;
}

/**
 * Performs a health check on the database connection.
 * Returns true if connection is healthy, false otherwise.
 */
export async function healthCheck(): Promise<boolean> {
  try {
    const client = await getClient();
    await client.$queryRaw`SELECT 1 as health_check`;
    return true;
  } catch (error) {
    console.error('❌ Database health check failed:', (error as Error).message);
    return false;
  }
}

/**
 * Ensures database is connected. Call during service startup.
 * Throws if connection cannot be established.
 */
export async function ensureConnected(): Promise<void> {
  await getClient();
}

/**
 * Gracefully disconnects from the database.
 * Call during service shutdown.
 */
export async function disconnect(): Promise<void> {
  if (prismaInstance) {
    try {
      await prismaInstance.$disconnect();
      console.log('🔌 Database disconnected gracefully.');
    } catch (error) {
      console.error('⚠️  Error during database disconnect:', (error as Error).message);
    } finally {
      prismaInstance = null;
      isConnected = false;
      connectionPromise = null;
    }
  }
}

/**
 * Returns connection status
 */
export function isConnectionHealthy(): boolean {
  return isConnected && prismaInstance !== null;
}

// Graceful shutdown handlers
let shutdownRegistered = false;

function registerShutdownHandlers(): void {
  if (shutdownRegistered) return;
  shutdownRegistered = true;

  const shutdown = async (signal: string) => {
    console.log(`\n📡 Received ${signal}. Initiating graceful shutdown...`);
    await disconnect();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('beforeExit', () => disconnect());
}

// Register shutdown handlers on module load
registerShutdownHandlers();
