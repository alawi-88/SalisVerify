import { UnauthorizedException, ExecutionContext } from '@nestjs/common';
import { InternalServiceGuard } from './internal-service.guard';

describe('InternalServiceGuard', () => {
  let guard: InternalServiceGuard;
  const internalSecret = 'test-internal-secret-value';

  function createMockContext(internalSecretHeader?: string): ExecutionContext {
    const request: any = {
      headers: {} as Record<string, string>,
      ip: '127.0.0.1',
    };
    if (internalSecretHeader !== undefined) {
      request.headers['x-internal-secret'] = internalSecretHeader;
    }
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.INTERNAL_SERVICE_SECRET = internalSecret;
    guard = new InternalServiceGuard();
  });

  it('should return true when secret matches', () => {
    const ctx = createMockContext(internalSecret);

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should throw UnauthorizedException when INTERNAL_SERVICE_SECRET is not configured', () => {
    delete process.env.INTERNAL_SERVICE_SECRET;
    const ctx = createMockContext(internalSecret);

    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(ctx)).toThrow('Internal service authentication unavailable');
  });

  it('should throw UnauthorizedException when no x-internal-secret header', () => {
    const ctx = createMockContext();

    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(ctx)).toThrow('Internal service authentication required');
  });

  it('should throw UnauthorizedException when secret does not match', () => {
    const ctx = createMockContext('wrong-secret');

    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(ctx)).toThrow('Invalid internal service credentials');
  });

  it('should throw when secrets differ by one character (timing-safe)', () => {
    const ctx = createMockContext(internalSecret + 'x');

    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(ctx)).toThrow('Invalid internal service credentials');
  });
});
