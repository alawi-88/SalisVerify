import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RateLimitService } from '../services/rate-limit.service';

export interface RateLimitConfig {
  /** Max requests allowed per window. */
  limit: number;
  /** Window size in seconds. */
  windowSeconds: number;
  /**
   * What to key the limit by. Defaults to 'ip'.
   *  - 'ip': rate limit per source IP (good for login/register brute force)
   *  - 'ip+body-email': key by IP + email in body (defeats IP rotation during
   *    targeted credential stuffing against a single account)
   */
  keyBy?: 'ip' | 'ip+body-email';
  /** Optional label used in the Redis key for observability. */
  label?: string;
}

const RATE_LIMIT_KEY = 'rate-limit-config';

/**
 * Decorator to configure rate-limiting on a controller method.
 *
 * @example
 *   @Post('login')
 *   @RateLimit({ limit: 5, windowSeconds: 900, keyBy: 'ip+body-email', label: 'login' })
 */
export const RateLimit = (config: RateLimitConfig) => SetMetadata(RATE_LIMIT_KEY, config);

/**
 * Guard that enforces `@RateLimit(...)` metadata via the Redis-backed
 * RateLimitService. Returns 429 with Retry-After header on exceed.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly rateLimit: RateLimitService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const config = this.reflector.get<RateLimitConfig>(RATE_LIMIT_KEY, context.getHandler());
    if (!config) return true;

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();

    const key = this.buildKey(request, config);
    const result = await this.rateLimit.check(key, config.limit, config.windowSeconds);

    // Emit standard rate-limit headers so clients can back off gracefully.
    response.setHeader('X-RateLimit-Limit', result.limit);
    response.setHeader('X-RateLimit-Remaining', result.remaining);

    if (!result.allowed) {
      response.setHeader('Retry-After', result.retryAfter);
      this.logger.warn(
        `Rate limit hit: key=${key} limit=${result.limit} retryAfter=${result.retryAfter}s`,
      );
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Too many requests — please slow down.',
          retryAfter: result.retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  private buildKey(request: any, config: RateLimitConfig): string {
    const ip = this.extractIp(request);
    const label = config.label || request.route?.path || 'default';

    if (config.keyBy === 'ip+body-email') {
      const email = (request.body?.email || '').toLowerCase().trim();
      return `${label}:${ip}:${email}`;
    }
    return `${label}:${ip}`;
  }

  private extractIp(request: any): string {
    // Railway / Cloudflare / Vercel chain — trust X-Forwarded-For first hop.
    const xff = request.headers['x-forwarded-for'];
    if (typeof xff === 'string') {
      return xff.split(',')[0].trim();
    }
    return request.ip || request.connection?.remoteAddress || 'unknown';
  }
}
