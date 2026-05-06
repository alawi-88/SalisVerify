import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

// Mock argon2 before importing anything that uses it
jest.mock('argon2', () => ({
  verify: jest.fn(),
  hash: jest.fn(() => 'hashed-password'),
  argon2id: 2,
}));

import * as argon2 from 'argon2';

describe('AuthService', () => {
  let service: AuthService;
  let mockUsersService: any;
  let mockJwtService: any;
  let mockTenantCreationService: any;
  let mockTokenBlacklistService: any;

  const tenantId = '00000000-0000-0000-0000-000000000001';

  const mockUser = {
    id: 'user-1',
    email: 'test@example.com',
    name: 'Test User',
    role: 'tenant_owner',
    passwordHash: 'argon2-hashed-password',
    mfaEnabled: false,
  };

  beforeEach(() => {
    jest.clearAllMocks();

    mockUsersService = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      updateLastLogin: jest.fn(),
    };

    mockJwtService = {
      sign: jest.fn(() => 'mock-token'),
      verify: jest.fn(),
    };

    mockTenantCreationService = {
      registerTenant: jest.fn(),
    };

    mockTokenBlacklistService = {
      blacklist: jest.fn(),
      isBlacklisted: jest.fn(),
      isRevokedByTimestamp: jest.fn(),
      revokeAllForUser: jest.fn(),
    };

    service = new AuthService(
      mockUsersService as any,
      mockJwtService as any,
      mockTenantCreationService as any,
      mockTokenBlacklistService as any,
    );
  });

  describe('login', () => {
    const loginDto = { email: 'test@example.com', password: 'password123' };

    it('should return tokens and user on valid credentials', async () => {
      mockUsersService.findByEmail.mockResolvedValue(mockUser);
      (argon2.verify as jest.Mock).mockResolvedValue(true);

      const result = await service.login(loginDto, tenantId);

      expect(mockUsersService.findByEmail).toHaveBeenCalledWith(loginDto.email, tenantId);
      expect(argon2.verify).toHaveBeenCalledWith(mockUser.passwordHash, loginDto.password);
      expect(result.accessToken).toBe('mock-token');
      expect(result.refreshToken).toBe('mock-token');
      expect(result.expiresIn).toBe(3600);
      expect(result.user).toEqual({
        id: mockUser.id,
        email: mockUser.email,
        name: mockUser.name,
        role: mockUser.role,
        mfaEnabled: mockUser.mfaEnabled,
      });
    });

    it('should update lastLogin after successful login', async () => {
      mockUsersService.findByEmail.mockResolvedValue(mockUser);
      (argon2.verify as jest.Mock).mockResolvedValue(true);

      await service.login(loginDto, tenantId);

      expect(mockUsersService.updateLastLogin).toHaveBeenCalledWith(mockUser.id, tenantId);
    });

    it('should throw UnauthorizedException if user not found', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);

      await expect(service.login(loginDto, tenantId)).rejects.toThrow(UnauthorizedException);
      await expect(service.login(loginDto, tenantId)).rejects.toThrow('Invalid credentials');
    });

    it('should throw UnauthorizedException if password is invalid', async () => {
      mockUsersService.findByEmail.mockResolvedValue(mockUser);
      (argon2.verify as jest.Mock).mockResolvedValue(false);

      await expect(service.login(loginDto, tenantId)).rejects.toThrow(UnauthorizedException);
    });

    it('should call jwtService.sign with correct payload for access and refresh tokens', async () => {
      mockUsersService.findByEmail.mockResolvedValue(mockUser);
      (argon2.verify as jest.Mock).mockResolvedValue(true);

      await service.login(loginDto, tenantId);

      // Two calls: access token and refresh token
      expect(mockJwtService.sign).toHaveBeenCalledTimes(2);
      // Access token call (first call)
      const accessCall = mockJwtService.sign.mock.calls[0][0];
      expect(accessCall.sub).toBe(mockUser.id);
      expect(accessCall.userId).toBe(mockUser.id);
      expect(accessCall.tenantId).toBe(tenantId);
      expect(accessCall.role).toBe(mockUser.role);
      expect(accessCall.jti).toBeDefined();
      // Refresh token call (second call) should have expiresIn '7d'
      expect(mockJwtService.sign.mock.calls[1][1]).toEqual({ expiresIn: '7d' });
    });
  });

  describe('register', () => {
    const registerDto = {
      email: 'new@example.com',
      password: 'StrongP@ss1',
      name: 'New User',
      companyName: 'Test Corp',
    };

    const mockTenant = { id: 'tenant-new', slug: 'test-corp' };
    const mockCreatedUser = {
      id: 'user-new',
      email: registerDto.email,
      name: registerDto.name,
      role: 'tenant_owner',
      mfaEnabled: false,
    };

    it('should create tenant, hash password, create user, and return tokens', async () => {
      mockTenantCreationService.registerTenant.mockResolvedValue(mockTenant);
      mockUsersService.create.mockResolvedValue(mockCreatedUser);

      const result = await service.register(registerDto);

      expect(mockTenantCreationService.registerTenant).toHaveBeenCalledWith(registerDto.companyName);
      expect(argon2.hash).toHaveBeenCalledWith(registerDto.password, { type: argon2.argon2id });
      expect(mockUsersService.create).toHaveBeenCalledWith(
        {
          email: registerDto.email,
          passwordHash: 'hashed-password',
          name: registerDto.name,
          role: 'tenant_owner',
        },
        mockTenant.id,
      );
      expect(result.accessToken).toBe('mock-token');
      expect(result.refreshToken).toBe('mock-token');
      expect(result.tenantId).toBe(mockTenant.id);
      expect(result.tenantSlug).toBe(mockTenant.slug);
    });

    it('should return user info with mfaEnabled=false', async () => {
      mockTenantCreationService.registerTenant.mockResolvedValue(mockTenant);
      mockUsersService.create.mockResolvedValue(mockCreatedUser);

      const result = await service.register(registerDto);

      expect(result.user).toEqual({
        id: mockCreatedUser.id,
        email: mockCreatedUser.email,
        name: mockCreatedUser.name,
        role: 'tenant_owner',
        mfaEnabled: false,
      });
    });

    it('should set expiresIn to 3600', async () => {
      mockTenantCreationService.registerTenant.mockResolvedValue(mockTenant);
      mockUsersService.create.mockResolvedValue(mockCreatedUser);

      const result = await service.register(registerDto);
      expect(result.expiresIn).toBe(3600);
    });

    it('should propagate errors from tenantCreationService', async () => {
      mockTenantCreationService.registerTenant.mockRejectedValue(new Error('Tenant creation failed'));

      await expect(service.register(registerDto)).rejects.toThrow('Tenant creation failed');
    });
  });

  describe('refreshToken', () => {
    const refreshDto = { refreshToken: 'valid-refresh-token' };

    const validPayload = {
      sub: 'user-1',
      userId: 'user-1',
      tenantId,
      role: 'tenant_owner',
      jti: 'jti-123',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 604800,
    };

    it('should return new tokens when refresh token is valid', async () => {
      mockJwtService.verify.mockReturnValue(validPayload);
      mockTokenBlacklistService.isBlacklisted.mockResolvedValue(false);
      mockTokenBlacklistService.isRevokedByTimestamp.mockResolvedValue(false);
      mockUsersService.findById.mockResolvedValue(mockUser);

      const result = await service.refreshToken(refreshDto, tenantId);

      expect(result.accessToken).toBe('mock-token');
      expect(result.refreshToken).toBe('mock-token');
      expect(result.expiresIn).toBe(3600);
    });

    it('should blacklist the old refresh token', async () => {
      mockJwtService.verify.mockReturnValue(validPayload);
      mockTokenBlacklistService.isBlacklisted.mockResolvedValue(false);
      mockTokenBlacklistService.isRevokedByTimestamp.mockResolvedValue(false);
      mockUsersService.findById.mockResolvedValue(mockUser);

      await service.refreshToken(refreshDto, tenantId);

      expect(mockTokenBlacklistService.blacklist).toHaveBeenCalledWith(
        validPayload.jti,
        expect.any(Number),
      );
    });

    it('should throw if token JTI is blacklisted', async () => {
      mockJwtService.verify.mockReturnValue(validPayload);
      mockTokenBlacklistService.isBlacklisted.mockResolvedValue(true);

      await expect(service.refreshToken(refreshDto, tenantId)).rejects.toThrow('Token has been revoked');
    });

    it('should throw if tokens are revoked by timestamp', async () => {
      mockJwtService.verify.mockReturnValue(validPayload);
      mockTokenBlacklistService.isBlacklisted.mockResolvedValue(false);
      mockTokenBlacklistService.isRevokedByTimestamp.mockResolvedValue(true);

      await expect(service.refreshToken(refreshDto, tenantId)).rejects.toThrow('All sessions have been revoked');
    });

    it('should throw if tenant does not match', async () => {
      mockJwtService.verify.mockReturnValue({ ...validPayload, tenantId: 'different-tenant' });
      mockTokenBlacklistService.isBlacklisted.mockResolvedValue(false);
      mockTokenBlacklistService.isRevokedByTimestamp.mockResolvedValue(false);

      await expect(service.refreshToken(refreshDto, tenantId)).rejects.toThrow('Invalid refresh token');
    });

    it('should throw if user no longer exists', async () => {
      mockJwtService.verify.mockReturnValue(validPayload);
      mockTokenBlacklistService.isBlacklisted.mockResolvedValue(false);
      mockTokenBlacklistService.isRevokedByTimestamp.mockResolvedValue(false);
      mockUsersService.findById.mockResolvedValue(null);

      await expect(service.refreshToken(refreshDto, tenantId)).rejects.toThrow('User not found');
    });

    it('should throw UnauthorizedException for invalid token', async () => {
      mockJwtService.verify.mockImplementation(() => {
        throw new Error('jwt malformed');
      });

      await expect(service.refreshToken(refreshDto, tenantId)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('logout', () => {
    it('should blacklist the refresh token', async () => {
      const payload = { jti: 'jti-1', exp: Math.floor(Date.now() / 1000) + 3600 };
      mockJwtService.verify.mockReturnValue(payload);

      await service.logout('refresh-token');

      expect(mockTokenBlacklistService.blacklist).toHaveBeenCalledWith('jti-1', expect.any(Number));
    });

    it('should blacklist both tokens when accessToken is provided', async () => {
      const refreshPayload = { jti: 'jti-refresh', exp: Math.floor(Date.now() / 1000) + 3600 };
      const accessPayload = { jti: 'jti-access', exp: Math.floor(Date.now() / 1000) + 1800 };
      mockJwtService.verify
        .mockReturnValueOnce(refreshPayload)
        .mockReturnValueOnce(accessPayload);

      await service.logout('refresh-token', 'access-token');

      expect(mockTokenBlacklistService.blacklist).toHaveBeenCalledTimes(2);
      expect(mockTokenBlacklistService.blacklist).toHaveBeenCalledWith('jti-refresh', expect.any(Number));
      expect(mockTokenBlacklistService.blacklist).toHaveBeenCalledWith('jti-access', expect.any(Number));
    });

    it('should handle expired access token gracefully', async () => {
      const refreshPayload = { jti: 'jti-r', exp: Math.floor(Date.now() / 1000) + 3600 };
      mockJwtService.verify
        .mockReturnValueOnce(refreshPayload)
        .mockImplementationOnce(() => { throw new Error('jwt expired'); });

      // Should not throw
      await expect(service.logout('refresh-token', 'expired-access')).resolves.toBeUndefined();
      // Only refresh token should be blacklisted
      expect(mockTokenBlacklistService.blacklist).toHaveBeenCalledTimes(1);
    });

    it('should handle invalid refresh token gracefully', async () => {
      mockJwtService.verify.mockImplementation(() => { throw new Error('invalid'); });

      await expect(service.logout('invalid-token')).resolves.toBeUndefined();
    });
  });

  describe('revokeAllUserTokens', () => {
    it('should delegate to tokenBlacklistService.revokeAllForUser', async () => {
      await service.revokeAllUserTokens('user-1', tenantId);

      expect(mockTokenBlacklistService.revokeAllForUser).toHaveBeenCalledWith('user-1', tenantId);
    });
  });

  describe('getCurrentUser', () => {
    it('should return sanitized user data', async () => {
      mockUsersService.findById.mockResolvedValue(mockUser);

      const result = await service.getCurrentUser('user-1', tenantId);

      expect(result).toEqual({
        id: mockUser.id,
        email: mockUser.email,
        name: mockUser.name,
        role: mockUser.role,
        mfaEnabled: mockUser.mfaEnabled,
      });
    });

    it('should not include passwordHash in result', async () => {
      mockUsersService.findById.mockResolvedValue(mockUser);

      const result = await service.getCurrentUser('user-1', tenantId);

      expect((result as any).passwordHash).toBeUndefined();
    });

    it('should throw UnauthorizedException if user not found', async () => {
      mockUsersService.findById.mockResolvedValue(null);

      await expect(service.getCurrentUser('nonexistent', tenantId)).rejects.toThrow(UnauthorizedException);
      await expect(service.getCurrentUser('nonexistent', tenantId)).rejects.toThrow('User not found');
    });
  });
});
