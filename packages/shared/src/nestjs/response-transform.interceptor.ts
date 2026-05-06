import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Request } from 'express';
import { ApiResponse } from '../types';

/**
 * Response interceptor that wraps all successful responses
 * in the standard ApiResponse format
 */
@Injectable()
export class ResponseTransformInterceptor<T>
  implements NestInterceptor<T, ApiResponse<T>>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler
  ): Observable<ApiResponse<T>> {
    const request = context.switchToHttp().getRequest<Request>();

    return next.handle().pipe(
      map((data) => {
        // If response is already in ApiResponse format, pass through
        if (this.isApiResponse(data)) {
          return data as ApiResponse<T>;
        }

        // Wrap in standard format
        return {
          success: true,
          data,
          meta: {
            timestamp: new Date().toISOString(),
            requestId: request.headers['x-request-id'] as string,
            path: request.url,
            version: 'v1',
          },
        };
      })
    );
  }

  private isApiResponse(data: unknown): boolean {
    if (typeof data !== 'object' || data === null) {
      return false;
    }
    const obj = data as Record<string, unknown>;
    return (
      'success' in obj &&
      typeof obj.success === 'boolean' &&
      'meta' in obj &&
      typeof obj.meta === 'object'
    );
  }
}
