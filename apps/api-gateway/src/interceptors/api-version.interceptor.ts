import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';

/**
 * API version string. Exposed as `X-API-Version` response header on every request.
 *
 * Read from environment (set by Railway deploy) or falls back to "v1" matching
 * the route prefix. Updated in tandem with `app.setGlobalPrefix('api/v1')`.
 */
const API_VERSION = process.env.API_VERSION || 'v1';

/**
 * Interceptor that adds `X-API-Version` to all responses.
 *
 * Gives clients a way to detect version changes and helps with deprecation
 * rollouts — browsers/SDKs can warn on version mismatch.
 */
@Injectable()
export class ApiVersionInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const response = context.switchToHttp().getResponse();
    response.setHeader('X-API-Version', API_VERSION);
    return next.handle();
  }
}
