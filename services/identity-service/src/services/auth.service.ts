import { Injectable, UnauthorizedException, BadRequestException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { UsersService } from './users.service';
import { TenantCreationService } from './tenant-creation.service';
import { TokenBlacklistService } from './token-blacklist.service';
import { LoginDto, RegisterDto, RefreshTokenDto, AuthResponse } from '../dto/auth.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly tenantCreationService: TenantCreationService,
    private readonly tokenBlacklistService: TokenBlacklistService,
  ) {}

  /**
   * Authenticate a user by email/password within a tenant scope.
   * Returns JWT access + refresh tokens and a sanitised user profile.
   */
  async login(dto: LoginDto, tenantId: string): Promise<AuthResponse> {
    this.logger.log(`Login attempt: email=${dto.email}, tenantId=${tenantId}`);
    const user = await this.usersService.findByEmail(dto.email, tenantId);
    if (!user) {
      this.logger.warn(`User not found: email=${dto.email} in tenant=${tenantId}`);
      throw new UnauthorizedException('Invalid credentials');
    }
    const isPasswordValid = await argon2.verify(user.passwordHash, dto.password);
    if (!isPasswordValid) throw new UnauthorizedException('Invalid credentials');
    const tokens = await this.generateTokens(user.id, tenantId, user.role);
    await this.usersService.updateLastLogin(user.id, tenantId);
    return { ...tokens, expiresIn: 3600, user: { id: user.id, email: user.email, name: user.name, role: user.role, mfaEnabled: user.mfaEnabled } };
  }

  /**
   * Register a new user and create their organization (tenant)
   * This creates a new tenant with the company name, initializes the schema,
   * and creates the first user as tenant_owner
   */
  async register(dto: RegisterDto): Promise<AuthResponse> {
    this.logger.log(`Registering new user: ${dto.email} for company: ${dto.companyName}`);

    // 1. Create the tenant (organization)
    const tenant = await this.tenantCreationService.registerTenant(dto.companyName);
    this.logger.log(`Tenant created: ${tenant.id} (${tenant.slug})`);

    // 2. Hash password
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });

    // 3. Create user as tenant_owner in the new tenant
    const user = await this.usersService.create(
      {
        email: dto.email,
        passwordHash,
        name: dto.name,
        role: 'tenant_owner', // First user is always tenant owner
      },
      tenant.id,
    );
    this.logger.log(`User created: ${user.id} as tenant_owner`);

    // 4. Generate tokens with tenant ID
    const tokens = await this.generateTokens(user.id, tenant.id, user.role);

    // 5. Return response with tenant info
    return {
      ...tokens,
      expiresIn: 3600,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        mfaEnabled: false,
      },
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
    };
  }

  async refreshToken(dto: RefreshTokenDto, tenantId: string): Promise<AuthResponse> {
    try {
      // Verify the refresh token
      const payload = this.jwtService.verify(dto.refreshToken);

      // Check if the refresh token has been blacklisted
      if (payload.jti) {
        const isRevoked = await this.tokenBlacklistService.isBlacklisted(payload.jti);
        if (isRevoked) {
          throw new UnauthorizedException('Token has been revoked');
        }
      }

      // Check if all tokens for this user have been revoked (e.g., password change)
      if (payload.iat) {
        const isRevoked = await this.tokenBlacklistService.isRevokedByTimestamp(
          payload.userId, tenantId, payload.iat,
        );
        if (isRevoked) {
          throw new UnauthorizedException('All sessions have been revoked');
        }
      }

      // Validate tenant match
      if (payload.tenantId !== tenantId) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      // Get user from database to ensure they still exist and are active
      const user = await this.usersService.findById(payload.userId, tenantId);
      if (!user) {
        throw new UnauthorizedException('User not found');
      }

      // Blacklist the old refresh token (one-time use)
      if (payload.jti && payload.exp) {
        const remainingTtl = payload.exp - Math.floor(Date.now() / 1000);
        if (remainingTtl > 0) {
          await this.tokenBlacklistService.blacklist(payload.jti, remainingTtl);
        }
      }

      // Generate new tokens
      const tokens = await this.generateTokens(user.id, tenantId, user.role);

      this.logger.debug(`Token refreshed for user ${user.id}`);

      return {
        ...tokens,
        expiresIn: 3600,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          mfaEnabled: user.mfaEnabled,
        },
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      this.logger.warn(`Token refresh failed: ${error.message}`);
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  /**
   * Log out by blacklisting both access and refresh tokens.
   * Tokens are added to the Redis blacklist with TTL matching their remaining lifetime.
   */
  async logout(refreshToken: string, accessToken?: string): Promise<void> {
    try {
      // Blacklist the refresh token
      const refreshPayload = this.jwtService.verify(refreshToken);
      if (refreshPayload.jti && refreshPayload.exp) {
        const remainingTtl = refreshPayload.exp - Math.floor(Date.now() / 1000);
        if (remainingTtl > 0) {
          await this.tokenBlacklistService.blacklist(refreshPayload.jti, remainingTtl);
        }
      }

      // Blacklist the access token if provided
      if (accessToken) {
        try {
          const accessPayload = this.jwtService.verify(accessToken);
          if (accessPayload.jti && accessPayload.exp) {
            const remainingTtl = accessPayload.exp - Math.floor(Date.now() / 1000);
            if (remainingTtl > 0) {
              await this.tokenBlacklistService.blacklist(accessPayload.jti, remainingTtl);
            }
          }
        } catch {
          // Access token may already be expired — that's fine
        }
      }

      this.logger.debug('User logged out successfully — tokens blacklisted');
    } catch {
      // Token is invalid, but that's fine for logout
      this.logger.debug('Logout called with invalid token');
    }
  }

  /**
   * Revoke all tokens for a user (e.g., on password change).
   * Uses a timestamp-based approach — any token issued before now is rejected.
   */
  async revokeAllUserTokens(userId: string, tenantId: string): Promise<void> {
    await this.tokenBlacklistService.revokeAllForUser(userId, tenantId);
  }

  /**
   * Retrieve the authenticated user's profile by ID within a tenant scope.
   * Returns a sanitised subset of user fields (no password hash).
   */
  async getCurrentUser(userId: string, tenantId: string) {
    const user = await this.usersService.findById(userId, tenantId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      mfaEnabled: user.mfaEnabled,
    };
  }

  /**
   * Generate a short-lived access token (default 1 h) and a 7-day refresh token.
   * Both tokens embed the userId, tenantId, role, and a unique JTI for revocation.
   */
  private async generateTokens(userId: string, tenantId: string, role: string) {
    const accessJti = randomUUID();
    const refreshJti = randomUUID();
    const payload = { sub: userId, userId, tenantId, role };

    const accessToken = this.jwtService.sign({ ...payload, jti: accessJti });
    const refreshToken = this.jwtService.sign({ ...payload, jti: refreshJti }, { expiresIn: '7d' });
    return { accessToken, refreshToken };
  }
}
