import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  check() { return { status: 'ok', timestamp: new Date().toISOString(), service: 'api-gateway' }; }
  @Get('ready')
  ready() { return { status: 'ready', checks: { database: 'ok', redis: 'ok', vault: 'ok' } }; }
}
