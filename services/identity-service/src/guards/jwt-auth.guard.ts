import { Injectable, ExecutionContext, UnauthorizedException, Inject } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Observable } from 'rxjs';
import { TokenBlacklistService } from '../services/token-blacklist.service';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    @Inject(TokenBlacklistService)
    private readonly tokenBlacklistService: TokenBlacklistService,
  ) {
    super();
  }

  canActivate(context: ExecutionContext): boolean | Promise<boolean> | Observable<boolean> {
    // First run Passport JWT validation (signature, expiry)
    const result = super.canActivate(context);

    // If it returns a Promise, chain the blacklist check
    if (result instanceof Promise) {
      return result.then(async (isValid) => {
        if (!isValid) return false;
        return this.checkBlacklist(context);
      });
    }

    // Synchronous result
    if (!result) return false;
    return this.checkBlacklist(context);
  }

  handleRequest(err: any, user: any, info: any) {
    if (err || !user) {
      throw err || new UnauthorizedException('Authentication required');
    }
    return user;
  }

  /**
   * Check if the token's JTI is blacklisted or if the user's tokens
   * have been globally revoked (e.g., after password change).
   */
  private async checkBlacklist(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) return false;

    // Extract JWT payload from the token to get JTI and IAT
    const authHeader = request.headers['authorization'];
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      try {
        // Decode without verification (already verified by Passport)
        const parts = token.split('.');
        if (parts.length === 3) {
          const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());

          // Check individual token blacklist
          if (payload.jti) {
            const isBlacklisted = await this.tokenBlacklistService.isBlacklisted(payload.jti);
            if (isBlacklisted) {
              throw new UnauthorizedException('Token has been revoked');
            }
          }

          // Check timestamp-based revocation (password change)
          if (payload.iat && payload.userId && payload.tenantId) {
            const isRevoked = await this.tokenBlacklistService.isRevokedByTimestamp(
              payload.userId, payload.tenantId, payload.iat,
            );
            if (isRevoked) {
              throw new UnauthorizedException('All sessions have been revoked');
            }
          }
        }
      } catch (error) {
        if (error instanceof UnauthorizedException) throw error;
        // If decoding fails, let the request through (Passport already validated)
      }
    }

    return true;
  }
}
