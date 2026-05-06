import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { timingSafeEqual } from 'crypto';

/**
 * Guard for service-to-service (internal) endpoints.
 *
 * Validates that the request includes the correct shared secret in
 * the `x-internal-secret` header. Uses constant-time comparison
 * to prevent timing attacks.
 *
 * The shared secret is configured via the INTERNAL_SERVICE_SECRET env var.
 */
@Injectable()
export class InternalServiceGuard implements CanActivate {
  private readonly logger = new Logger(InternalServiceGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const providedSecret = request.headers['x-internal-secret'];

    const expectedSecret = process.env.INTERNAL_SERVICE_SECRET;

    if (!expectedSecret) {
      this.logger.error(
        'INTERNAL_SERVICE_SECRET not configured — internal endpoints are inaccessible',
      );
      throw new UnauthorizedException('Internal service authentication unavailable');
    }

    if (!providedSecret || typeof providedSecret !== 'string') {
      throw new UnauthorizedException('Internal service authentication required');
    }

    // Constant-time comparison to prevent timing attacks
    const expected = Buffer.from(expectedSecret, 'utf-8');
    const provided = Buffer.from(providedSecret, 'utf-8');

    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
      this.logger.warn({
        message: 'Invalid internal service secret',
        remoteIp: request.ip,
      });
      throw new UnauthorizedException('Invalid internal service credentials');
    }

    return true;
  }
}
