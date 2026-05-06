import { UnauthorizedException, ExecutionContext } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { AdminGuard } from './admin.guard';

describe('AdminGuard', () => {
  let guard: AdminGuard;
  const jwtSecret = 'test-jwt-secret';

  function createMockContext(authorization?: string): ExecutionContext {
    const request: any = {
      headers: {} as Record<string, string>,
    };
    if (authorization !== undefined) {
      request.headers['authorization'] = authorization;
    }
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;
  }

  function signToken(payload: Record<string, any>, secret = jwtSecret): string {
    return jwt.sign(payload, secret);
  }

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.JWT_SECRET = jwtSecret;
    guard = new AdminGuard();
  });

  it('should throw UnauthorizedException when no Authorization header', () => {
    const ctx = createMockContext();

    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(ctx)).toThrow('Admin authentication required');
  });

  it('should throw UnauthorizedException when Authorization is not Bearer', () => {
    const ctx = createMockContext('Basic some-credentials');

    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(ctx)).toThrow('Admin authentication required');
  });

  it('should throw UnauthorizedException when JWT_SECRET is not configured', () => {
    delete process.env.JWT_SECRET;
    const token = signToken({ userId: 'u1', tenantId: 't1', role: 'super_admin' });
    const ctx = createMockContext(`Bearer ${token}`);

    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(ctx)).toThrow('Authentication service unavailable');
  });

  it.each(['super_admin', 'platform_admin', 'tenant_admin'])(
    'should allow %s role',
    (role) => {
      const token = signToken({ sub: 'u1', userId: 'u1', tenantId: 't1', role });
      const ctx = createMockContext(`Bearer ${token}`);

      expect(guard.canActivate(ctx)).toBe(true);

      const request = ctx.switchToHttp().getRequest() as any;
      expect(request.user).toEqual({
        userId: 'u1',
        tenantId: 't1',
        role,
      });
    },
  );

  it('should throw for non-admin role', () => {
    const token = signToken({ sub: 'u1', userId: 'u1', tenantId: 't1', role: 'viewer' });
    const ctx = createMockContext(`Bearer ${token}`);

    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(ctx)).toThrow('Admin role required');
  });

  it('should throw for expired token', () => {
    const token = jwt.sign(
      { sub: 'u1', userId: 'u1', tenantId: 't1', role: 'super_admin' },
      jwtSecret,
      { expiresIn: '-1s' },
    );
    const ctx = createMockContext(`Bearer ${token}`);

    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(ctx)).toThrow('Token expired');
  });

  it('should throw for token signed with wrong secret', () => {
    const token = signToken({ sub: 'u1', userId: 'u1', tenantId: 't1', role: 'super_admin' }, 'wrong-secret');
    const ctx = createMockContext(`Bearer ${token}`);

    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(ctx)).toThrow('Invalid token');
  });
});
