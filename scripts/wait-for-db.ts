#!/usr/bin/env npx ts-node
/**
 * Salis Platform - Database Wait Utility
 *
 * Waits for PostgreSQL to be ready before proceeding.
 * Uses intelligent polling with timeout instead of hardcoded delays.
 *
 * Usage:
 *   npx ts-node scripts/wait-for-db.ts
 *
 * Exit codes:
 *   0 - Database is ready
 *   1 - Timeout or error
 */

import { config as dotenvConfig } from 'dotenv';
import { resolve } from 'path';
import { PrismaClient } from '@prisma/client';

// Load environment from monorepo root
const envPaths = [
  resolve(process.cwd(), '.env'),
  resolve(process.cwd(), '../.env'),
  resolve(__dirname, '../.env'),
];

for (const envPath of envPaths) {
  dotenvConfig({ path: envPath });
}

// Configuration
const MAX_WAIT_SECONDS = parseInt(process.env.DATABASE_WAIT_TIMEOUT || '60', 10);
const POLL_INTERVAL_MS = 1000;
const DATABASE_URL = process.env.DATABASE_URL;

/**
 * Extracts host and port from DATABASE_URL for display
 */
function getHostFromUrl(url: string): string {
  try {
    // postgresql://user:pass@host:port/dbname
    const match = url.match(/@([^:\/]+)(?::(\d+))?/);
    if (match) {
      const host = match[1];
      const port = match[2] || '5432';
      return `${host}:${port}`;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Attempts to connect to the database using Prisma
 */
async function tryConnect(): Promise<boolean> {
  const prisma = new PrismaClient({
    datasources: { db: { url: DATABASE_URL } },
    log: [],
  });

  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    await prisma.$disconnect();
    return true;
  } catch {
    try {
      await prisma.$disconnect();
    } catch {
      // Ignore cleanup errors
    }
    return false;
  }
}

/**
 * Main wait loop with timeout
 */
async function waitForDatabase(): Promise<void> {
  if (!DATABASE_URL) {
    console.error('❌ FATAL: DATABASE_URL environment variable is not set');
    console.error('   Please ensure .env file exists with valid DATABASE_URL');
    process.exit(1);
  }

  const host = getHostFromUrl(DATABASE_URL);
  console.log(`⏳ Waiting for PostgreSQL at ${host}...`);

  const startTime = Date.now();
  let dots = '';

  while (true) {
    const elapsedSeconds = (Date.now() - startTime) / 1000;

    // Check timeout
    if (elapsedSeconds > MAX_WAIT_SECONDS) {
      console.log(''); // New line after dots
      console.error(`\n❌ TIMEOUT: Database not ready after ${MAX_WAIT_SECONDS} seconds`);
      console.error('\nTroubleshooting:');
      console.error('  1. Check PostgreSQL is running: docker ps | grep postgres');
      console.error('  2. Verify DATABASE_URL in .env');
      console.error('  3. Check network connectivity');
      console.error(`  4. Increase timeout: DATABASE_WAIT_TIMEOUT=${MAX_WAIT_SECONDS * 2}`);
      process.exit(1);
    }

    // Try to connect
    const connected = await tryConnect();

    if (connected) {
      console.log(''); // New line after dots
      console.log(`✅ Database ready after ${elapsedSeconds.toFixed(1)}s`);
      process.exit(0);
    }

    // Show progress
    dots += '.';
    if (dots.length > 30) {
      process.stdout.write(`\r⏳ Waiting for PostgreSQL at ${host}${dots.slice(-30)}`);
    } else {
      process.stdout.write('.');
    }

    // Wait before next attempt
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

// Run the wait loop
waitForDatabase().catch((error) => {
  console.error('\n❌ Unexpected error:', error.message);
  process.exit(1);
});
