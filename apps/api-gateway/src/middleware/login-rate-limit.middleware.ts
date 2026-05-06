import { Injectable, NestMiddleware, HttpStatus } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

/**
 * Rate limiter for login attempts to prevent brute-force attacks.
 *
 * Tracks login attempts per IP + tenant combination.
 * After MAX_ATTEMPTS within WINDOW_MS, blocks further attempts until the window expires.
 *
 * In production, replace the in-memory store with Redis for multi-instance support.
 */
@Injectable()
export class LoginRateLimitMiddleware implements NestMiddleware {
  private static readonly MAX_ATTEMPTS = 5;
  private static readonly WINDOW_MS = 15 * 60 * 1000; // 15 minutes

  // In-memory store: key => { count, resetAt }
  private readonly attempts = new Map<string, { count: number; resetAt: number }>();

  use(req: Request, res: Response, next: NextFunction) {
    // Only apply to POST /auth/login
    if (req.method !== 'POST') {
      return next();
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const tenantId = req.headers['x-tenant-id'] || 'unknown';
    const key = `login:${ip}:${tenantId}`;

    const now = Date.now();
    const entry = this.attempts.get(key);

    // Clean expired entries
    if (entry && now > entry.resetAt) {
      this.attempts.delete(key);
    }

    const current = this.attempts.get(key);

    if (current && current.count >= LoginRateLimitMiddleware.MAX_ATTEMPTS) {
      const retryAfterMs = current.resetAt - now;
      const retryAfterSec = Math.ceil(retryAfterMs / 1000);

      res.set('Retry-After', retryAfterSec.toString());
      res.status(HttpStatus.TOO_MANY_REQUESTS).json({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message: `Too many login attempts. Try again in ${Math.ceil(retryAfterSec / 60)} minutes.`,
        error: 'Too Many Requests',
      });
      return;
    }

    // Increment attempt counter
    if (current) {
      current.count++;
    } else {
      this.attempts.set(key, {
        count: 1,
        resetAt: now + LoginRateLimitMiddleware.WINDOW_MS,
      });
    }

    // Periodically clean old entries (every 100 requests)
    if (this.attempts.size > 1000) {
      for (const [k, v] of this.attempts) {
        if (now > v.resetAt) this.attempts.delete(k);
      }
    }

    next();
  }
}
