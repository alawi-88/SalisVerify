import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of, lastValueFrom } from 'rxjs';
import { ResponseTransformInterceptor } from './response-transform.interceptor';

describe('ResponseTransformInterceptor', () => {
  let interceptor: ResponseTransformInterceptor<any>;
  let mockExecutionContext: ExecutionContext;
  let mockCallHandler: CallHandler;

  const mockRequest = {
    url: '/api/v1/workflows',
    headers: { 'x-request-id': 'req-456' },
  };

  beforeEach(() => {
    interceptor = new ResponseTransformInterceptor();
    mockExecutionContext = {
      switchToHttp: () => ({
        getRequest: () => mockRequest,
        getResponse: () => ({}),
      }),
      getClass: jest.fn(),
      getHandler: jest.fn(),
      getArgs: jest.fn(),
      getArgByIndex: jest.fn(),
      switchToRpc: jest.fn(),
      switchToWs: jest.fn(),
      getType: jest.fn(),
    } as any;
  });

  // ---------------------------------------------------------------------------
  // Wraps plain data
  // ---------------------------------------------------------------------------
  it('should wrap plain data in ApiResponse format', async () => {
    const data = { id: 'wf-001', name: 'KYC' };
    mockCallHandler = { handle: () => of(data) };

    const result$ = interceptor.intercept(mockExecutionContext, mockCallHandler);
    const result = await lastValueFrom(result$);

    expect(result.success).toBe(true);
    expect(result.data).toEqual(data);
    expect(result.meta.timestamp).toBeDefined();
    expect(result.meta.path).toBe('/api/v1/workflows');
    expect(result.meta.version).toBe('v1');
  });

  // ---------------------------------------------------------------------------
  // Passes through ApiResponse
  // ---------------------------------------------------------------------------
  it('should pass through data already in ApiResponse format', async () => {
    const apiResponse = {
      success: true,
      data: { id: 1 },
      meta: { timestamp: '2024-01-01T00:00:00.000Z', version: 'v1' },
    };
    mockCallHandler = { handle: () => of(apiResponse) };

    const result$ = interceptor.intercept(mockExecutionContext, mockCallHandler);
    const result = await lastValueFrom(result$);

    // Should return the original object unchanged
    expect(result).toEqual(apiResponse);
  });

  // ---------------------------------------------------------------------------
  // isApiResponse detection
  // ---------------------------------------------------------------------------
  it('should not treat non-objects as ApiResponse', async () => {
    mockCallHandler = { handle: () => of('plain string') };

    const result$ = interceptor.intercept(mockExecutionContext, mockCallHandler);
    const result = await lastValueFrom(result$);

    expect(result.success).toBe(true);
    expect(result.data).toBe('plain string');
  });

  it('should not treat null as ApiResponse', async () => {
    mockCallHandler = { handle: () => of(null) };

    const result$ = interceptor.intercept(mockExecutionContext, mockCallHandler);
    const result = await lastValueFrom(result$);

    expect(result.success).toBe(true);
    expect(result.data).toBeNull();
  });
});
