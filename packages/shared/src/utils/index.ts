import * as crypto from 'crypto';

export { validateServiceEnv } from './env-validator';

export function generateUUID(): string { return crypto.randomUUID(); }
export function sha256(value: string): string { return crypto.createHash('sha256').update(value).digest('hex'); }
export function slugify(text: string): string { return text.toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/[\s_-]+/g, '-'); }
export function maskSensitive(value: string, visibleChars = 4): string {
  if (!value || value.length <= visibleChars) return '*'.repeat(value?.length || 0);
  return '*'.repeat(value.length - visibleChars) + value.slice(-visibleChars);
}
export function sleep(ms: number): Promise<void> { return new Promise(resolve => setTimeout(resolve, ms)); }
export class AppError extends Error {
  constructor(message: string, public code: string, public statusCode: number = 500) {
    super(message);
    this.name = 'AppError';
  }
}

// ============================================================================
// API RESPONSE HELPERS - Normalized Response Builders
// ============================================================================

import { ApiResponse, ApiError, PaginatedResponse, ErrorCodes } from '../types';

/**
 * Create a successful API response
 */
export function successResponse<T>(data: T, meta?: Partial<ApiResponse['meta']>): ApiResponse<T> {
  return {
    success: true,
    data,
    meta: {
      timestamp: new Date().toISOString(),
      version: 'v1',
      ...meta,
    },
  };
}

/**
 * Create an error API response
 */
export function errorResponse(
  errors: ApiError | ApiError[],
  meta?: Partial<ApiResponse['meta']>
): ApiResponse<never> {
  return {
    success: false,
    errors: Array.isArray(errors) ? errors : [errors],
    meta: {
      timestamp: new Date().toISOString(),
      version: 'v1',
      ...meta,
    },
  };
}

/**
 * Create a paginated API response
 */
export function paginatedResponse<T>(
  data: T[],
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
  },
  meta?: Partial<ApiResponse['meta']>
): PaginatedResponse<T> {
  const totalPages = Math.ceil(pagination.totalItems / pagination.pageSize);
  return {
    success: true,
    data,
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      totalItems: pagination.totalItems,
      totalPages,
      hasNextPage: pagination.page < totalPages,
      hasPreviousPage: pagination.page > 1,
    },
    meta: {
      timestamp: new Date().toISOString(),
      version: 'v1',
      ...meta,
    },
  };
}

/**
 * Create a single API error object
 */
export function createApiError(
  code: string,
  message: string,
  field?: string,
  details?: Record<string, unknown>
): ApiError {
  return { code, message, field, details };
}

/**
 * Create validation error response
 */
export function validationErrorResponse(
  errors: { field: string; message: string }[],
  meta?: Partial<ApiResponse['meta']>
): ApiResponse<never> {
  return errorResponse(
    errors.map((e) => createApiError(ErrorCodes.VALIDATION_ERROR, e.message, e.field)),
    meta
  );
}

/**
 * Create a not found error response
 */
export function notFoundResponse(
  resource: string,
  identifier?: string,
  meta?: Partial<ApiResponse['meta']>
): ApiResponse<never> {
  const message = identifier
    ? `${resource} with ID '${identifier}' not found`
    : `${resource} not found`;
  return errorResponse(createApiError(ErrorCodes.NOT_FOUND, message), meta);
}

/**
 * HTTP status code mapping from error codes
 */
export function getHttpStatusFromErrorCode(code: string): number {
  const statusMap: Record<string, number> = {
    [ErrorCodes.VALIDATION_ERROR]: 400,
    [ErrorCodes.INVALID_INPUT]: 400,
    [ErrorCodes.MISSING_FIELD]: 400,
    [ErrorCodes.INVALID_FORMAT]: 400,
    [ErrorCodes.UNAUTHORIZED]: 401,
    [ErrorCodes.INVALID_API_KEY]: 401,
    [ErrorCodes.EXPIRED_API_KEY]: 401,
    [ErrorCodes.FORBIDDEN]: 403,
    [ErrorCodes.INSUFFICIENT_PERMISSIONS]: 403,
    [ErrorCodes.NOT_FOUND]: 404,
    [ErrorCodes.RESOURCE_NOT_FOUND]: 404,
    [ErrorCodes.WORKFLOW_NOT_FOUND]: 404,
    [ErrorCodes.VERIFICATION_NOT_FOUND]: 404,
    [ErrorCodes.CONFLICT]: 409,
    [ErrorCodes.DUPLICATE_RESOURCE]: 409,
    [ErrorCodes.RATE_LIMIT_EXCEEDED]: 429,
    [ErrorCodes.PROVIDER_ERROR]: 502,
    [ErrorCodes.PROVIDER_TIMEOUT]: 504,
    [ErrorCodes.PROVIDER_UNAVAILABLE]: 503,
    [ErrorCodes.INTERNAL_ERROR]: 500,
    [ErrorCodes.DATABASE_ERROR]: 500,
  };
  return statusMap[code] || 500;
}
