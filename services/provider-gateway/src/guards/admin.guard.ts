import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { AdminTokenBlacklistService } from '../services/token-blacklist.service';

/**
 * Roles permitted to access admin endpoints.
 */
const ADMIN_ROLES = new Set([
  'super_admin',
  'platform_admin',
  'tenant_admin',
]);

interface AdminJwtPayload {
  sub: string;
  userId: string;
  tenantId?: string;
  role: string;
  jti?: string;
  iat?: number;
  exp?: number;
}

/**
 * Guard that validates JWT tokens and enforces admin role requirements.
 *
 * Extracts the Bearer token from the Authorization header, verifies it
 * against JWT_SECRET, checks the Redis-backed blacklist for revocation
 * (via JTI), and finally checks that the user has an admin role.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  private readonly logger = new Logger(AdminGuard.name);

  constructor(private readonly blacklist: AdminTokenBlacklistService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers['authorization'];

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Admin authentication required');
    }

    const token = authHeader.substring(7);
    const jwtSecret = process.env.JWT_SECRET;

    if (!jwtSecret) {
      this.logger.error('JWT_SECRET not configured — cannot validate admin tokens');
      throw new UnauthorizedException('Authentication service unavailable');
    }

    let payload: AdminJwtPayload;
    try {
      payload = jwt.verify(token, jwtSecret) as AdminJwtPayload;
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new UnauthorizedException('Token expired');
      }
      if (error instanceof jwt.JsonWebTokenError) {
        throw new UnauthorizedException('Invalid token');
      }
      throw new UnauthorizedException('Authentication failed');
    }

    // Blacklist check — survives process restart (was an in-memory Set).
    if (payload.jti && (await this.blacklist.isBlacklisted(payload.jti))) {
      throw new UnauthorizedException('Token has been revoked');
    }

    if (!ADMIN_ROLES.has(payload.role)) {
      this.logger.warn({
        message: 'Non-admin role attempted admin access',
        userId: payload.userId,
        role: payload.role,
      });
      throw new UnauthorizedException('Admin role required');
    }

    // Attach user context to request
    request.user = {
      userId: payload.userId,
      tenantId: payload.tenantId,
      role: payload.role,
    };

    return true;
  }
}
