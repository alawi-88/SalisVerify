import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

/**
 * Shape of the decoded JWT payload attached to every authenticated request.
 * `sub` is the standard JWT subject (equals `userId`).
 */
export interface JwtPayload {
  sub: string;
  userId: string;
  tenantId: string;
  role: string;
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      throw new Error(
        'JWT_SECRET environment variable is required. ' +
        'Set it in your .env file or environment configuration.',
      );
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtSecret,
    });
  }

  /**
   * Passport callback invoked after JWT signature verification succeeds.
   * Returns the user context object that NestJS attaches to `request.user`.
   */
  async validate(payload: JwtPayload) {
    if (!payload.userId || !payload.tenantId) {
      throw new UnauthorizedException('Invalid token payload');
    }

    return {
      userId: payload.userId,
      tenantId: payload.tenantId,
      role: payload.role,
    };
  }
}
