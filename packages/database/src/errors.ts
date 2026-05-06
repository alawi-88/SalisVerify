/**
 * @salis/database - Prisma Error Handling Utilities
 *
 * Provides typed error handling for common Prisma error codes.
 * Use these helpers instead of catching raw errors in services.
 */

import { Prisma } from '@prisma/client';

/** Prisma error codes for common database constraint violations */
export const PrismaErrorCode = {
  UNIQUE_CONSTRAINT: 'P2002',
  FOREIGN_KEY_CONSTRAINT: 'P2003',
  RECORD_NOT_FOUND: 'P2025',
} as const;

/**
 * Type guard: checks if an error is a Prisma known request error.
 */
export function isPrismaError(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError;
}

/**
 * Checks if the error is a unique constraint violation (P2002).
 * Optionally checks which field(s) caused the violation.
 */
export function isUniqueConstraintError(
  error: unknown,
  field?: string,
): boolean {
  if (!isPrismaError(error)) return false;
  if (error.code !== PrismaErrorCode.UNIQUE_CONSTRAINT) return false;
  if (field && error.meta?.target) {
    const targets = error.meta.target as string[];
    return Array.isArray(targets) ? targets.includes(field) : false;
  }
  return true;
}

/**
 * Checks if the error is a foreign key constraint violation (P2003).
 */
export function isForeignKeyError(error: unknown): boolean {
  return isPrismaError(error) && error.code === PrismaErrorCode.FOREIGN_KEY_CONSTRAINT;
}

/**
 * Checks if the error is a record-not-found error (P2025).
 */
export function isNotFoundError(error: unknown): boolean {
  return isPrismaError(error) && error.code === PrismaErrorCode.RECORD_NOT_FOUND;
}

/**
 * Extracts a human-readable message from a Prisma error.
 * Returns null if the error is not a Prisma error.
 */
export function getPrismaErrorMessage(error: unknown): string | null {
  if (!isPrismaError(error)) return null;

  switch (error.code) {
    case PrismaErrorCode.UNIQUE_CONSTRAINT: {
      const fields = (error.meta?.target as string[])?.join(', ') || 'unknown field';
      return `A record with this ${fields} already exists`;
    }
    case PrismaErrorCode.FOREIGN_KEY_CONSTRAINT: {
      const field = (error.meta?.field_name as string) || 'reference';
      return `Invalid ${field}: referenced record does not exist`;
    }
    case PrismaErrorCode.RECORD_NOT_FOUND:
      return 'Record not found';
    default:
      return `Database error: ${error.message}`;
  }
}
