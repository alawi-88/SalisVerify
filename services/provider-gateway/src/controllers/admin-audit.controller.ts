import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../guards/admin.guard';
import { AdminAuditService } from '../services/admin-audit.service';

@Controller('admin/audit')
@UseGuards(AdminGuard)
export class AdminAuditController {
  constructor(private readonly auditService: AdminAuditService) {}

  @Get()
  async list(
    @Query('action') action?: string,
    @Query('resourceType') resourceType?: string,
    @Query('actorEmail') actorEmail?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 50;
    const parsedOffset = offset ? parseInt(offset, 10) : 0;

    return this.auditService.list({
      action,
      resourceType,
      actorEmail,
      limit: Math.min(Math.max(parsedLimit, 1), 200),
      offset: Math.max(parsedOffset, 0),
    });
  }
}
