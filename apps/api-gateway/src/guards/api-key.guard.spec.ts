import { UnauthorizedException, ForbiddenException, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiKeyGuard } from './api-key.guard';

describe('ApiKeyGuard', () => {
  let guard: ApiKeyGuard;
  let mockApiKeyService: any;
  let mockReflector: any;

  function createMockContext(overrides: {
    authorization?: string;
    method?: string;
    path?: string;
    handler?: Function;
    classRef?: Function;
  } = {}): ExecutionContext {
    const request = {
      headers: {} as Record<string, string>,
      method: overrides.method || 'GET',
      path: overrides.path || '/test',
      route: overrides.path ? { path: overrides.path } : undefined,
    };
    if (overrides.authorization !== undefined) {
      request.headers['authorization'] = overrides.authorization;
    }
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      getHandler: () => overrides.handler || (() => {}),
      getClass: () => overrides.classRef || class {},
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    jest.clearAllMocks();

    mockApiKeyService = {
      validate: jest.fn(),
    };

    mockReflector = {
      getAllAndOverride: jest.fn().mockReturnValue(null),
    };

    guard = new ApiKeyGuard(mockApiKeyService, mockReflector);
  });

  it('should throw UnauthorizedException when no authorization header', async () => {
    const ctx = createMockContext({});

    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    await expect(guard.canActivate(ctx)).rejects.toThrow('API key required');
  });

  it('should throw UnauthorizedException for invalid authorization format', async () => {
    const ctx = createMockContext({ authorization: 'Basic sk_test_123' });

    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    await expect(guard.canActivate(ctx)).rejects.toThrow('Invalid authorization format');
  });

  it('should throw UnauthorizedException for invalid or revoked key', async () => {
    mockApiKeyService.validate.mockResolvedValue({ valid: false });
    const ctx = createMockContext({ authorization: 'Bearer sk_test_invalidkey' });

    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    await expect(guard.canActivate(ctx)).rejects.toThrow('Invalid or revoked API key');
  });

  it('should return true and attach tenant context for valid key', async () => {
    mockApiKeyService.validate.mockResolvedValue({
      valid: true,
      tenantId: 'tenant-1',
      keyId: 'key-1',
      environment: 'sandbox',
      permissions: ['verification:create', 'verification:read'],
    });
    const ctx = createMockContext({ authorization: 'Bearer sk_test_validkey' });
    const request = ctx.switchToHttp().getRequest() as any;

    const result = await guard.canActivate(ctx);

    expect(result).toBe(true);
    expect(request.tenantId).toBe('tenant-1');
    expect(request.apiKeyId).toBe('key-1');
    expect(request.apiKeyEnvironment).toBe('sandbox');
    expect(request.apiKeyPermissions).toEqual(['verification:create', 'verification:read']);
  });

  it('should throw ForbiddenException when key lacks required permissions (decorator)', async () => {
    mockApiKeyService.validate.mockResolvedValue({
      valid: true,
      tenantId: 'tenant-1',
      keyId: 'key-1',
      environment: 'sandbox',
      permissions: ['verification:read'],
    });
    mockReflector.getAllAndOverride.mockReturnValue(['verification:create']);
    const ctx = createMockContext({ authorization: 'Bearer sk_test_noperm' });

    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    await expect(guard.canActivate(ctx)).rejects.toThrow('API key lacks required permissions');
  });

  it('should check route-based permissions when no decorator permissions', async () => {
    mockApiKeyService.validate.mockResolvedValue({
      valid: true,
      tenantId: 'tenant-1',
      keyId: 'key-1',
      environment: 'sandbox',
      permissions: ['verification:read'], // Missing verification:create
    });
    mockReflector.getAllAndOverride.mockReturnValue(null);
    const ctx = createMockContext({
      authorization: 'Bearer sk_test_routeperm',
      method: 'POST',
      path: '/verify',
    });

    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
  });

  it('should allow when permissions match route-based requirements', async () => {
    mockApiKeyService.validate.mockResolvedValue({
      valid: true,
      tenantId: 'tenant-1',
      keyId: 'key-1',
      environment: 'sandbox',
      permissions: ['verification:create', 'verification:read'],
    });
    mockReflector.getAllAndOverride.mockReturnValue(null);
    const ctx = createMockContext({
      authorization: 'Bearer sk_test_allperms',
      method: 'POST',
      path: '/verify',
    });

    const result = await guard.canActivate(ctx);

    expect(result).toBe(true);
  });

  it('should allow when no permissions are required for route', async () => {
    mockApiKeyService.validate.mockResolvedValue({
      valid: true,
      tenantId: 'tenant-1',
      keyId: 'key-1',
      environment: 'sandbox',
      permissions: [],
    });
    mockReflector.getAllAndOverride.mockReturnValue(null);
    const ctx = createMockContext({
      authorization: 'Bearer sk_test_noreq',
      method: 'GET',
      path: '/some-other-path',
    });

    const result = await guard.canActivate(ctx);

    expect(result).toBe(true);
  });
});
