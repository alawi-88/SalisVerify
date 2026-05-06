import {
  generateUUID,
  sha256,
  slugify,
  maskSensitive,
  sleep,
  AppError,
  successResponse,
  errorResponse,
  paginatedResponse,
  createApiError,
  validationErrorResponse,
  notFoundResponse,
  getHttpStatusFromErrorCode,
} from './index';
import { ErrorCodes } from '../types';

describe('Utils', () => {
  // ---------------------------------------------------------------------------
  // generateUUID
  // ---------------------------------------------------------------------------
  describe('generateUUID', () => {
    it('should return a valid UUID v4 format', () => {
      const uuid = generateUUID();
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      expect(uuid).toMatch(uuidRegex);
    });

    it('should generate unique UUIDs on consecutive calls', () => {
      const uuid1 = generateUUID();
      const uuid2 = generateUUID();
      expect(uuid1).not.toBe(uuid2);
    });
  });

  // ---------------------------------------------------------------------------
  // sha256
  // ---------------------------------------------------------------------------
  describe('sha256', () => {
    it('should return deterministic hash for same input', () => {
      const hash1 = sha256('hello');
      const hash2 = sha256('hello');
      expect(hash1).toBe(hash2);
    });

    it('should return different hashes for different inputs', () => {
      const hash1 = sha256('hello');
      const hash2 = sha256('world');
      expect(hash1).not.toBe(hash2);
    });

    it('should return a 64-character hex string', () => {
      const hash = sha256('test');
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  // ---------------------------------------------------------------------------
  // slugify
  // ---------------------------------------------------------------------------
  describe('slugify', () => {
    it('should lowercase and replace spaces with hyphens', () => {
      expect(slugify('Hello World')).toBe('hello-world');
    });

    it('should trim whitespace', () => {
      expect(slugify('  spaced  ')).toBe('spaced');
    });

    it('should replace special characters', () => {
      expect(slugify('Hello@World!')).toBe('helloworld');
    });

    it('should collapse multiple separators into one hyphen', () => {
      expect(slugify('hello   world___test')).toBe('hello-world-test');
    });
  });

  // ---------------------------------------------------------------------------
  // maskSensitive
  // ---------------------------------------------------------------------------
  describe('maskSensitive', () => {
    it('should mask with asterisks preserving last N chars', () => {
      expect(maskSensitive('1234567890', 4)).toBe('******7890');
    });

    it('should mask entire string when shorter than visible chars', () => {
      expect(maskSensitive('abc', 4)).toBe('***');
    });

    it('should handle empty string', () => {
      expect(maskSensitive('', 4)).toBe('');
    });

    it('should use default visible chars of 4', () => {
      expect(maskSensitive('12345678')).toBe('****5678');
    });
  });

  // ---------------------------------------------------------------------------
  // sleep
  // ---------------------------------------------------------------------------
  describe('sleep', () => {
    it('should resolve after the specified delay', async () => {
      const start = Date.now();
      await sleep(50);
      const elapsed = Date.now() - start;
      expect(elapsed).toBeGreaterThanOrEqual(40); // allow some timing variance
    });
  });

  // ---------------------------------------------------------------------------
  // AppError
  // ---------------------------------------------------------------------------
  describe('AppError', () => {
    it('should set message, code, and statusCode', () => {
      const err = new AppError('Something went wrong', 'CUSTOM_ERROR', 400);
      expect(err.message).toBe('Something went wrong');
      expect(err.code).toBe('CUSTOM_ERROR');
      expect(err.statusCode).toBe(400);
      expect(err.name).toBe('AppError');
    });

    it('should default statusCode to 500', () => {
      const err = new AppError('Server error', 'INTERNAL');
      expect(err.statusCode).toBe(500);
    });

    it('should be an instance of Error', () => {
      const err = new AppError('msg', 'CODE');
      expect(err).toBeInstanceOf(Error);
    });
  });

  // ---------------------------------------------------------------------------
  // successResponse
  // ---------------------------------------------------------------------------
  describe('successResponse', () => {
    it('should wrap data with success: true and meta', () => {
      const result = successResponse({ id: 1 });
      expect(result.success).toBe(true);
      expect(result.data).toEqual({ id: 1 });
      expect(result.meta.timestamp).toBeDefined();
      expect(result.meta.version).toBe('v1');
    });

    it('should merge additional meta', () => {
      const result = successResponse('ok', { path: '/test' });
      expect(result.meta.path).toBe('/test');
    });
  });

  // ---------------------------------------------------------------------------
  // errorResponse
  // ---------------------------------------------------------------------------
  describe('errorResponse', () => {
    it('should wrap single error in array with success: false', () => {
      const err = { code: 'ERR', message: 'fail' };
      const result = errorResponse(err);
      expect(result.success).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors![0].code).toBe('ERR');
    });

    it('should accept array of errors', () => {
      const errs = [
        { code: 'E1', message: 'err1' },
        { code: 'E2', message: 'err2' },
      ];
      const result = errorResponse(errs);
      expect(result.errors).toHaveLength(2);
    });
  });

  // ---------------------------------------------------------------------------
  // paginatedResponse
  // ---------------------------------------------------------------------------
  describe('paginatedResponse', () => {
    it('should calculate totalPages, hasNextPage, hasPreviousPage', () => {
      const result = paginatedResponse(
        [{ id: 1 }, { id: 2 }],
        { page: 2, pageSize: 2, totalItems: 5 },
      );

      expect(result.success).toBe(true);
      expect(result.pagination.totalPages).toBe(3);
      expect(result.pagination.hasNextPage).toBe(true);
      expect(result.pagination.hasPreviousPage).toBe(true);
    });

    it('should set hasNextPage false on last page', () => {
      const result = paginatedResponse(
        [{ id: 1 }],
        { page: 3, pageSize: 2, totalItems: 5 },
      );
      expect(result.pagination.hasNextPage).toBe(false);
    });

    it('should set hasPreviousPage false on first page', () => {
      const result = paginatedResponse(
        [{ id: 1 }],
        { page: 1, pageSize: 10, totalItems: 1 },
      );
      expect(result.pagination.hasPreviousPage).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // createApiError
  // ---------------------------------------------------------------------------
  describe('createApiError', () => {
    it('should create error object with code, message, and optional field', () => {
      const err = createApiError('VALIDATION_ERROR', 'Name is required', 'name');
      expect(err.code).toBe('VALIDATION_ERROR');
      expect(err.message).toBe('Name is required');
      expect(err.field).toBe('name');
    });

    it('should include details when provided', () => {
      const err = createApiError('ERR', 'msg', undefined, { extra: true });
      expect(err.details).toEqual({ extra: true });
    });
  });

  // ---------------------------------------------------------------------------
  // validationErrorResponse
  // ---------------------------------------------------------------------------
  describe('validationErrorResponse', () => {
    it('should create validation errors with VALIDATION_ERROR code', () => {
      const result = validationErrorResponse([
        { field: 'email', message: 'Invalid email' },
        { field: 'name', message: 'Required' },
      ]);

      expect(result.success).toBe(false);
      expect(result.errors).toHaveLength(2);
      expect(result.errors![0].code).toBe(ErrorCodes.VALIDATION_ERROR);
      expect(result.errors![0].field).toBe('email');
    });
  });

  // ---------------------------------------------------------------------------
  // notFoundResponse
  // ---------------------------------------------------------------------------
  describe('notFoundResponse', () => {
    it('should include identifier in message when provided', () => {
      const result = notFoundResponse('Workflow', 'wf-123');
      expect(result.errors![0].message).toContain("'wf-123'");
      expect(result.errors![0].code).toBe(ErrorCodes.NOT_FOUND);
    });

    it('should omit identifier when not provided', () => {
      const result = notFoundResponse('User');
      expect(result.errors![0].message).toBe('User not found');
    });
  });

  // ---------------------------------------------------------------------------
  // getHttpStatusFromErrorCode
  // ---------------------------------------------------------------------------
  describe('getHttpStatusFromErrorCode', () => {
    it('should map VALIDATION_ERROR to 400', () => {
      expect(getHttpStatusFromErrorCode(ErrorCodes.VALIDATION_ERROR)).toBe(400);
    });

    it('should map UNAUTHORIZED to 401', () => {
      expect(getHttpStatusFromErrorCode(ErrorCodes.UNAUTHORIZED)).toBe(401);
    });

    it('should map NOT_FOUND to 404', () => {
      expect(getHttpStatusFromErrorCode(ErrorCodes.NOT_FOUND)).toBe(404);
    });

    it('should map PROVIDER_ERROR to 502', () => {
      expect(getHttpStatusFromErrorCode(ErrorCodes.PROVIDER_ERROR)).toBe(502);
    });

    it('should default to 500 for unknown codes', () => {
      expect(getHttpStatusFromErrorCode('UNKNOWN_CODE')).toBe(500);
    });
  });
});
