import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../guards/admin.guard';
import { AdminStatsService, PlatformStats, ProviderUsageItem, ServiceHealth } from '../services/admin-stats.service';

@Controller('admin/stats')
@UseGuards(AdminGuard)
export class AdminStatsController {
  constructor(private readonly statsService: AdminStatsService) {}

  @Get('platform')
  async getPlatformStats(): Promise<PlatformStats> {
    return this.statsService.getPlatformStats();
  }

  @Get('provider-usage')
  async getProviderUsage(@Query('days') days?: string): Promise<ProviderUsageItem[]> {
    const parsedDays = days ? parseInt(days, 10) : 30;
    return this.statsService.getProviderUsage(Math.min(Math.max(parsedDays, 1), 365));
  }

  @Get('health')
  async getSystemHealth(): Promise<ServiceHealth[]> {
    return this.statsService.getSystemHealth();
  }
}
