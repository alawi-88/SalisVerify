import { UnauthorizedException, ExecutionContext } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let mockTokenBlacklistService: any;

  // Helper to create a base64url-encoded JWT with the given payload
  function makeToken(payload: Record<string, any>): string {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = Buffer.from('fake-signature').toString('base64url');
    return `${header}.${body}.${sig}`;
  }

  function createMockContext(overrides: {
    user?: any;
    authorization?: string;
  } = {}): ExecutionContext {
    const request = {
      headers: {} as Record<string, string>,
      user: overrides.user ?? null,
    };
    if (overrides.authorization !== undefined) {
      request.headers['authorization'] = overrides.authorization;
    }
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    jest.clearAllMocks();

    mockTokenBlacklistService = {
      isBlacklisted: jest.fn().mockResolvedValue(false),
      isRevokedByTimestamp: jest.fn().mockResolvedValue(false),
    };

    guard = new JwtAuthGuard(mockTokenBlacklistService);
  });

  describe('handleRequest', () => {
    it('should return user when user is present and no error', () => {
      const user = { id: 'user-1', role: 'admin' };
      const result = guard.handleRequest(null, user, null);
      expect(result).toBe(user);
    });

    it('should throw the provided error if err is set', () => {
      const err = new Error('some auth error');
      expect(() => guard.handleRequest(err, null, null)).toThrow(err);
    });

    it('should throw UnauthorizedException if no user and no error', () => {
      expect(() => guard.handleRequest(null, null, null)).toThrow(UnauthorizedException);
      expect(() => guard.handleRequest(null, null, null)).toThrow('Authentication required');
    });

    it('should throw UnauthorizedException if user is undefined', () => {
      expect(() => guard.handleRequest(null, undefined, null)).toThrow(UnauthorizedException);
    });
  });

  describe('checkBlacklist (private)', () => {
    // Access the private method via prototype or test through canActivate behavior
    // We test checkBlacklist indirectly by calling it directly since canActivate
    // depends on passport internals

    let checkBlacklist: (ctx: ExecutionContext) => Promise<boolean>;

    beforeEach(() => {
      checkBlacklist = (guard as any).checkBlacklist.bind(guard);
    });

    it('should return true when token is not blacklisted', async () => {
      const payload = { jti: 'jti-1', iat: 1700000000, userId: 'user-1', tenantId: 'tenant-1' };
      const token = makeToken(payload);
      const ctx = createMockContext({
        user: { id: 'user-1' },
        authorization: `Bearer ${token}`,
      });

      const result = await checkBlacklist(ctx);

      expect(result).toBe(true);
      expect(mockTokenBlacklistService.isBlacklisted).toHaveBeenCalledWith('jti-1');
      expect(mockTokenBlacklistService.isRevokedByTimestamp).toHaveBeenCalledWith('user-1', 'tenant-1', 1700000000);
    });

    it('should throw UnauthorizedException when JTI is blacklisted', async () => {
      mockTokenBlacklistService.isBlacklisted.mockResolvedValue(true);
      const payload = { jti: 'jti-revoked', userId: 'u1', tenantId: 't1' };
      const token = makeToken(payload);
      const ctx = createMockContext({
        user: { id: 'u1' },
        authorization: `Bearer ${token}`,
      });

      await expect(checkBlacklist(ctx)).rejects.toThrow('Token has been revoked');
    });

    it('should throw UnauthorizedException when tokens are revoked by timestamp', async () => {
      mockTokenBlacklistService.isRevokedByTimestamp.mockResolvedValue(true);
      const payload = { jti: 'jti-ok', iat: 1700000000, userId: 'u1', tenantId: 't1' };
      const token = makeToken(payload);
      const ctx = createMockContext({
        user: { id: 'u1' },
        authorization: `Bearer ${token}`,
      });

      await expect(checkBlacklist(ctx)).rejects.toThrow('All sessions have been revoked');
    });

    it('should return false when no user on request', async () => {
      const ctx = createMockContext({ user: null, authorization: 'Bearer some.jwt.here' });

      const result = await checkBlacklist(ctx);

      expect(result).toBe(false);
    });
  });
});
