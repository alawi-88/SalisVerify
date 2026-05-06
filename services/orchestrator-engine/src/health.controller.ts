import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  private readonly startedAt = new Date();

  @Get()
  check() {
    return {
      status: 'ok',
      service: 'orchestrator-engine',
      timestamp: new Date().toISOString(),
      uptime: Math.floor((Date.now() - this.startedAt.getTime()) / 1000),
    };
  }

  @Get('ready')
  ready() {
    return { status: 'ready', service: 'orchestrator-engine' };
  }
}
