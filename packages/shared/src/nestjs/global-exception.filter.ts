import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ApiResponse, ApiError, ErrorCodes } from '../types';

/**
 * Global exception filter that normalizes all error responses
 * to the standard ApiResponse format
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('GlobalExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status: number;
    let errors: ApiError[];

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const resp = exceptionResponse as Record<string, unknown>;

        // Handle class-validator errors
        if (Array.isArray(resp.message)) {
          errors = resp.message.map((msg: string) => ({
            code: ErrorCodes.VALIDATION_ERROR,
            message: msg,
          }));
        } else {
          errors = [{
            code: this.getErrorCodeFromStatus(status),
            message: resp.message as string || exception.message,
            details: resp.error ? { error: resp.error } : undefined,
          }];
        }
      } else {
        errors = [{
          code: this.getErrorCodeFromStatus(status),
          message: String(exceptionResponse),
        }];
      }
    } else if (exception instanceof Error) {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      errors = [{
        code: ErrorCodes.INTERNAL_ERROR,
        message: process.env.NODE_ENV === 'production'
          ? 'An unexpected error occurred'
          : exception.message,
        details: process.env.NODE_ENV === 'production'
          ? undefined
          : { stack: exception.stack },
      }];
    } else {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      errors = [{
        code: ErrorCodes.INTERNAL_ERROR,
        message: 'An unexpected error occurred',
      }];
    }

    // Log error (always log full details server-side)
    this.logger.error(
      `[${request.method}] ${request.url} - ${status}`,
      exception instanceof Error ? exception.stack : String(exception)
    );

    const errorResponse: ApiResponse<never> = {
      success: false,
      errors,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: request.headers['x-request-id'] as string,
        path: request.url,
        version: 'v1',
      },
    };

    response.status(status).json(errorResponse);
  }

  private getErrorCodeFromStatus(status: number): string {
    const statusCodeMap: Record<number, string> = {
      [HttpStatus.BAD_REQUEST]: ErrorCodes.VALIDATION_ERROR,
      [HttpStatus.UNAUTHORIZED]: ErrorCodes.UNAUTHORIZED,
      [HttpStatus.FORBIDDEN]: ErrorCodes.FORBIDDEN,
      [HttpStatus.NOT_FOUND]: ErrorCodes.NOT_FOUND,
      [HttpStatus.CONFLICT]: ErrorCodes.CONFLICT,
      [HttpStatus.TOO_MANY_REQUESTS]: ErrorCodes.RATE_LIMIT_EXCEEDED,
      [HttpStatus.INTERNAL_SERVER_ERROR]: ErrorCodes.INTERNAL_ERROR,
      [HttpStatus.BAD_GATEWAY]: ErrorCodes.PROVIDER_ERROR,
      [HttpStatus.SERVICE_UNAVAILABLE]: ErrorCodes.PROVIDER_UNAVAILABLE,
      [HttpStatus.GATEWAY_TIMEOUT]: ErrorCodes.PROVIDER_TIMEOUT,
    };
    return statusCodeMap[status] || ErrorCodes.INTERNAL_ERROR;
  }
}
