import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { prisma } from '@salis/database';
import * as argon2 from 'argon2';
import * as jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { AdminTokenBlacklistService } from './token-blacklist.service';

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
}

export interface AdminAuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
  };
}

interface AdminJwtPayload {
  sub: string;
  userId: string;
  role: string;
  jti: string;
}

@Injectable()
export class AdminAuthService {
  private readonly logger = new Logger(AdminAuthService.name);

  constructor(private readonly blacklist: AdminTokenBlacklistService) {}

  private get jwtSecret(): string {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error('JWT_SECRET not configured');
    return secret;
  }

  /** Extract remaining token lifetime in seconds from a JWT payload. */
  private remainingTtl(payload: { exp?: number }): number {
    if (!payload.exp) return 3600; // default 1h if no exp
    return Math.max(1, payload.exp - Math.floor(Date.now() / 1000));
  }

  async login(email: string, password: string): Promise<AdminAuthResponse> {
    const users = await prisma.$queryRaw<
      { id: string; email: string; password_hash: string; name: string; role: string; is_active: boolean }[]
    >`
      SELECT id, email, password_hash, name, role, is_active
      FROM public.admin_users
      WHERE email = ${email}
    `;

    if (!users.length) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const user = users[0];

    if (!user.is_active) {
      throw new UnauthorizedException('Account is disabled');
    }

    const valid = await argon2.verify(user.password_hash, password);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Update last_login_at
    await prisma.$executeRaw`
      UPDATE public.admin_users SET last_login_at = NOW(), updated_at = NOW()
      WHERE id::text = ${user.id}
    `;

    this.logger.log(`Admin login: ${email} (${user.role})`);
    return this.generateTokens(user);
  }

  async refreshToken(refreshTokenStr: string): Promise<AdminAuthResponse> {
    let payload: AdminJwtPayload & { exp?: number };
    try {
      payload = jwt.verify(refreshTokenStr, this.jwtSecret) as AdminJwtPayload & { exp?: number };
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new UnauthorizedException('Refresh token expired');
      }
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Blacklist check via JTI — survives process restart (was an in-memory Set).
    if (payload.jti && (await this.blacklist.isBlacklisted(payload.jti))) {
      throw new UnauthorizedException('Token has been revoked');
    }

    // Verify user still exists and is active
    const users = await prisma.$queryRaw<
      { id: string; email: string; name: string; role: string; is_active: boolean }[]
    >`
      SELECT id, email, name, role, is_active
      FROM public.admin_users
      WHERE id::text = ${payload.userId}
    `;

    if (!users.length || !users[0].is_active) {
      throw new UnauthorizedException('User not found or disabled');
    }

    // One-time use: blacklist the refresh token's JTI for its remaining life.
    if (payload.jti) {
      await this.blacklist.blacklist(payload.jti, this.remainingTtl(payload));
    }

    return this.generateTokens(users[0]);
  }

  async logout(accessToken?: string, refreshToken?: string): Promise<void> {
    // Decode (not verify) so we can blacklist even if the token is about to expire.
    // We don't need signature validation for logout — invalid tokens are already useless.
    const addToBlacklist = async (token: string) => {
      try {
        const decoded = jwt.decode(token) as (AdminJwtPayload & { exp?: number }) | null;
        if (decoded?.jti) {
          await this.blacklist.blacklist(decoded.jti, this.remainingTtl(decoded));
        }
      } catch {
        // Malformed token — nothing to blacklist.
      }
    };

    if (accessToken) await addToBlacklist(accessToken);
    if (refreshToken) await addToBlacklist(refreshToken);
    this.logger.log('Admin logout');
  }

  async getCurrentUser(userId: string): Promise<AdminUser> {
    const users = await prisma.$queryRaw<
      { id: string; email: string; name: string; role: string; is_active: boolean; last_login_at: Date; created_at: Date }[]
    >`
      SELECT id, email, name, role, is_active, last_login_at, created_at
      FROM public.admin_users
      WHERE id::text = ${userId}
    `;

    if (!users.length) {
      throw new UnauthorizedException('User not found');
    }

    const u = users[0];
    return {
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      isActive: u.is_active,
      lastLoginAt: u.last_login_at,
      createdAt: u.created_at,
    };
  }

  private generateTokens(user: { id: string; email: string; name: string; role: string }): AdminAuthResponse {
    const accessPayload: AdminJwtPayload = {
      sub: user.id,
      userId: user.id,
      role: user.role,
      jti: uuidv4(),
    };

    const refreshPayload: AdminJwtPayload = {
      sub: user.id,
      userId: user.id,
      role: user.role,
      jti: uuidv4(),
    };

    const accessToken = jwt.sign(accessPayload, this.jwtSecret, { expiresIn: '1h' });
    const refreshToken = jwt.sign(refreshPayload, this.jwtSecret, { expiresIn: '7d' });

    return {
      accessToken,
      refreshToken,
      expiresIn: 3600,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    };
  }
}
