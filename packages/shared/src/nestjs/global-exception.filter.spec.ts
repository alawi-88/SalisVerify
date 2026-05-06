import { HttpException, HttpStatus, ArgumentsHost } from '@nestjs/common';
import { GlobalExceptionFilter } from './global-exception.filter';
import { ErrorCodes } from '../types';

describe('GlobalExceptionFilter', () => {
  let filter: GlobalExceptionFilter;
  let mockResponse: any;
  let mockRequest: any;
  let mockHost: ArgumentsHost;

  beforeEach(() => {
    filter = new GlobalExceptionFilter();
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    mockRequest = {
      method: 'GET',
      url: '/api/test',
      headers: { 'x-request-id': 'req-123' },
    };
    mockHost = {
      switchToHttp: () => ({
        getResponse: () => mockResponse,
        getRequest: () => mockRequest,
      }),
      getArgs: jest.fn(),
      getArgByIndex: jest.fn(),
      switchToRpc: jest.fn(),
      switchToWs: jest.fn(),
      getType: jest.fn(),
    } as any;
  });

  // ---------------------------------------------------------------------------
  // HttpException
  // ---------------------------------------------------------------------------
  it('should map HttpException status code and extract message', () => {
    const exception = new HttpException('Not Found', HttpStatus.NOT_FOUND);

    filter.catch(exception, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    const body = mockResponse.json.mock.calls[0][0];
    expect(body.success).toBe(false);
    expect(body.errors[0].code).toBe(ErrorCodes.NOT_FOUND);
    expect(body.errors[0].message).toBe('Not Found');
  });

  // ---------------------------------------------------------------------------
  // HttpException with object response
  // ---------------------------------------------------------------------------
  it('should extract message from object response', () => {
    const exception = new HttpException(
      { statusCode: 400, message: 'Bad request data', error: 'Bad Request' },
      HttpStatus.BAD_REQUEST,
    );

    filter.catch(exception, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    const body = mockResponse.json.mock.calls[0][0];
    expect(body.errors[0].message).toBe('Bad request data');
    expect(body.errors[0].details).toEqual({ error: 'Bad Request' });
  });

  // ---------------------------------------------------------------------------
  // HttpException with array message (class-validator)
  // ---------------------------------------------------------------------------
  it('should map class-validator array messages to validation errors', () => {
    const exception = new HttpException(
      { statusCode: 400, message: ['name must not be empty', 'email is invalid'] },
      HttpStatus.BAD_REQUEST,
    );

    filter.catch(exception, mockHost);

    const body = mockResponse.json.mock.calls[0][0];
    expect(body.errors).toHaveLength(2);
    expect(body.errors[0].code).toBe(ErrorCodes.VALIDATION_ERROR);
    expect(body.errors[0].message).toBe('name must not be empty');
    expect(body.errors[1].message).toBe('email is invalid');
  });

  // ---------------------------------------------------------------------------
  // Generic Error (non-HttpException)
  // ---------------------------------------------------------------------------
  it('should handle generic Error with 500 status and show message in dev', () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test'; // non-production

    const error = new Error('Database connection failed');

    filter.catch(error, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    const body = mockResponse.json.mock.calls[0][0];
    expect(body.errors[0].code).toBe(ErrorCodes.INTERNAL_ERROR);
    expect(body.errors[0].message).toBe('Database connection failed');

    process.env.NODE_ENV = originalEnv;
  });

  // ---------------------------------------------------------------------------
  // Unknown exception
  // ---------------------------------------------------------------------------
  it('should handle non-Error exception with generic 500 message', () => {
    filter.catch('some string error', mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    const body = mockResponse.json.mock.calls[0][0];
    expect(body.errors[0].code).toBe(ErrorCodes.INTERNAL_ERROR);
    expect(body.errors[0].message).toBe('An unexpected error occurred');
  });

  // ---------------------------------------------------------------------------
  // Response format
  // ---------------------------------------------------------------------------
  it('should always include success:false, errors array, and meta with timestamp', () => {
    const exception = new HttpException('Test', HttpStatus.FORBIDDEN);

    filter.catch(exception, mockHost);

    const body = mockResponse.json.mock.calls[0][0];
    expect(body).toHaveProperty('success', false);
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.meta).toBeDefined();
    expect(body.meta.timestamp).toBeDefined();
    expect(body.meta.requestId).toBe('req-123');
    expect(body.meta.path).toBe('/api/test');
    expect(body.meta.version).toBe('v1');
  });
});
