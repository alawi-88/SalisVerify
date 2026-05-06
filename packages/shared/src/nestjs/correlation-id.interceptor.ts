import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { randomUUID } from 'crypto';

/**
 * Interceptor that adds correlation IDs to all requests for distributed tracing.
 *
 * - Reads `x-correlation-id` from incoming request headers (set by upstream services)
 * - Generates a new UUID if not present
 * - Attaches it to the response headers
 * - Logs request start/end with timing and correlation ID
 */
@Injectable()
export class CorrelationIdInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();

    // Use existing correlation ID or generate new one
    const correlationId =
      request.headers['x-correlation-id'] || randomUUID();

    // Attach to request for downstream use
    request.correlationId = correlationId;
    request.headers['x-correlation-id'] = correlationId;

    // Attach to response headers
    response.setHeader('x-correlation-id', correlationId);

    const { method, url } = request;
    const startTime = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          const duration = Date.now() - startTime;
          const statusCode = response.statusCode;
          this.logger.log(
            JSON.stringify({
              correlationId,
              method,
              url,
              statusCode,
              duration,
            }),
          );
        },
        error: (error) => {
          const duration = Date.now() - startTime;
          const statusCode = error.status || error.statusCode || 500;
          this.logger.error(
            JSON.stringify({
              correlationId,
              method,
              url,
              statusCode,
              duration,
              error: error.message,
            }),
          );
        },
      }),
    );
  }
}
