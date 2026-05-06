import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of, lastValueFrom } from 'rxjs';
import { CorrelationIdInterceptor } from './correlation-id.interceptor';

describe('CorrelationIdInterceptor', () => {
  let interceptor: CorrelationIdInterceptor;
  let mockRequest: any;
  let mockResponse: any;
  let mockExecutionContext: ExecutionContext;
  let mockCallHandler: CallHandler;

  beforeEach(() => {
    interceptor = new CorrelationIdInterceptor();
    mockRequest = {
      headers: {},
      method: 'POST',
      url: '/api/v1/verify',
    };
    mockResponse = {
      statusCode: 200,
      setHeader: jest.fn(),
    };
    mockExecutionContext = {
      switchToHttp: () => ({
        getRequest: () => mockRequest,
        getResponse: () => mockResponse,
      }),
      getClass: jest.fn(),
      getHandler: jest.fn(),
      getArgs: jest.fn(),
      getArgByIndex: jest.fn(),
      switchToRpc: jest.fn(),
      switchToWs: jest.fn(),
      getType: jest.fn(),
    } as any;
    mockCallHandler = { handle: () => of({ ok: true }) };
  });

  // ---------------------------------------------------------------------------
  // Generates new UUID
  // ---------------------------------------------------------------------------
  it('should generate new UUID when no x-correlation-id header present', async () => {
    const result$ = interceptor.intercept(mockExecutionContext, mockCallHandler);
    await lastValueFrom(result$);

    // correlationId should be set on request
    expect(mockRequest.correlationId).toBeDefined();
    expect(mockRequest.headers['x-correlation-id']).toBeDefined();
    // Should be a valid UUID format
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    expect(mockRequest.correlationId).toMatch(uuidRegex);
  });

  // ---------------------------------------------------------------------------
  // Reuses existing correlation ID
  // ---------------------------------------------------------------------------
  it('should reuse existing x-correlation-id from request headers', async () => {
    const existingId = 'existing-correlation-id-123';
    mockRequest.headers['x-correlation-id'] = existingId;

    const result$ = interceptor.intercept(mockExecutionContext, mockCallHandler);
    await lastValueFrom(result$);

    expect(mockRequest.correlationId).toBe(existingId);
    expect(mockRequest.headers['x-correlation-id']).toBe(existingId);
  });

  // ---------------------------------------------------------------------------
  // Attaches to response header
  // ---------------------------------------------------------------------------
  it('should attach correlation ID to response header', async () => {
    const result$ = interceptor.intercept(mockExecutionContext, mockCallHandler);
    await lastValueFrom(result$);

    expect(mockResponse.setHeader).toHaveBeenCalledWith(
      'x-correlation-id',
      expect.any(String),
    );
  });

  // ---------------------------------------------------------------------------
  // Logs request with timing
  // ---------------------------------------------------------------------------
  it('should log request with correlation ID, method, url, status, and duration', async () => {
    // Spy on logger (it uses JSON.stringify for structured logging)
    const logSpy = jest.spyOn((interceptor as any).logger, 'log');

    const result$ = interceptor.intercept(mockExecutionContext, mockCallHandler);
    await lastValueFrom(result$);

    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('"method":"POST"'),
    );
    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('"url":"/api/v1/verify"'),
    );
    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('"duration"'),
    );
  });
});
