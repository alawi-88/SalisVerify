import { Controller, Get } from '@nestjs/common';

/**
 * Generic health check controller for all services.
 * Provides /health (liveness) and /health/ready (readiness) endpoints.
 *
 * Usage: Add to your module's controllers array.
 * The service name is detected from the SERVICE_NAME env var or defaults to 'unknown'.
 */
@Controller('health')
export class HealthController {
  private readonly serviceName = process.env.SERVICE_NAME || 'unknown';
  private readonly startedAt = new Date();

  @Get()
  check() {
    return {
      status: 'ok',
      service: this.serviceName,
      timestamp: new Date().toISOString(),
      uptime: Math.floor((Date.now() - this.startedAt.getTime()) / 1000),
    };
  }

  @Get('ready')
  ready() {
    return {
      status: 'ready',
      service: this.serviceName,
      timestamp: new Date().toISOString(),
    };
  }
}
