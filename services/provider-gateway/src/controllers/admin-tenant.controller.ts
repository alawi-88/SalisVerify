import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  UseGuards,
  Req,
  BadRequestException,
} from '@nestjs/common';
import {
  AdminTenantService,
  CreateTenantInput,
  UpdateTenantInput,
  ListTenantsParams,
} from '../services/admin-tenant.service';
import { AdminAuditService } from '../services/admin-audit.service';
import { AdminGuard } from '../guards/admin.guard';

/**
 * Admin Tenant Controller
 *
 * Admin-only endpoints for managing platform tenants (customers).
 * All endpoints require admin authentication via JWT with admin role.
 *
 * Provides CRUD operations, status management, plan changes, and usage statistics.
 */

interface CreateTenantDto {
  name: string;
  slug?: string;
  plan?: 'starter' | 'professional' | 'enterprise';
  adminEmail: string;
  adminName: string;
  adminPassword: string;
}

interface UpdateTenantDto {
  name?: string;
  settings?: Record<string, unknown>;
}

interface UpdateStatusDto {
  status: 'active' | 'suspended';
}

interface UpdatePlanDto {
  plan: 'starter' | 'professional' | 'enterprise';
}

interface ResetPasswordDto {
  newPassword: string;
}

@Controller('admin/tenants')
@UseGuards(AdminGuard)
export class AdminTenantController {
  constructor(
    private readonly tenantService: AdminTenantService,
    private readonly auditService: AdminAuditService,
  ) {}

  /**
   * List all tenants with pagination and filtering
   * GET /admin/tenants?status=active&plan=starter&search=acme&page=1&limit=20
   */
  @Get()
  async list(
    @Query('status') status?: string,
    @Query('plan') plan?: string,
    @Query('search') search?: string,
    @Query('page') pageStr?: string,
    @Query('limit') limitStr?: string
  ) {
    const params: ListTenantsParams = {
      status,
      plan,
      search,
      page: pageStr ? parseInt(pageStr, 10) : undefined,
      limit: limitStr ? parseInt(limitStr, 10) : undefined,
    };

    return this.tenantService.list(params);
  }

  /**
   * Get summary statistics for all tenants
   * GET /admin/tenants/summary
   */
  @Get('summary')
  async getSummary() {
    return this.tenantService.getSummaryStats();
  }

  /**
   * Get tenant by ID with optional stats
   * GET /admin/tenants/:id
   * GET /admin/tenants/:id?includeStats=false
   */
  @Get(':id')
  async getById(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('includeStats') includeStatsStr?: string
  ) {
    const includeStats = includeStatsStr !== 'false';
    return this.tenantService.getById(id, includeStats);
  }

  /**
   * Get tenant usage statistics
   * GET /admin/tenants/:id/stats
   */
  @Get(':id/stats')
  async getStats(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantService.getStats(id);
  }

  /**
   * Get detailed tenant statistics (provider breakdown, team, recent activity)
   * GET /admin/tenants/:id/detailed-stats
   */
  @Get(':id/detailed-stats')
  async getDetailedStats(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantService.getDetailedStats(id);
  }

  /**
   * Create a new tenant with admin user
   * POST /admin/tenants
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateTenantDto, @Req() req: any) {
    const input: CreateTenantInput = {
      name: dto.name,
      slug: dto.slug,
      plan: dto.plan,
      adminEmail: dto.adminEmail,
      adminName: dto.adminName,
      adminPassword: dto.adminPassword,
    };

    const result = await this.tenantService.create(input);
    this.auditService.log({
      action: 'tenant.create',
      actorId: req.user?.userId,
      actorEmail: req.user?.email,
      resourceType: 'tenant',
      resourceId: result.id,
      details: { name: dto.name, plan: dto.plan || 'starter' },
      ipAddress: req.ip,
    });
    return result;
  }

  /**
   * Update tenant info
   * PUT /admin/tenants/:id
   */
  @Put(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantDto,
    @Req() req: any,
  ) {
    const input: UpdateTenantInput = {
      name: dto.name,
      settings: dto.settings,
    };

    const result = await this.tenantService.update(id, input);
    this.auditService.log({
      action: 'tenant.update',
      actorId: req.user?.userId,
      actorEmail: req.user?.email,
      resourceType: 'tenant',
      resourceId: id,
      details: { name: dto.name },
      ipAddress: req.ip,
    });
    return result;
  }

  /**
   * Activate a suspended tenant
   * POST /admin/tenants/:id/activate
   */
  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  async activate(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const result = await this.tenantService.updateStatus(id, 'active');
    this.auditService.log({ action: 'tenant.activate', actorId: req.user?.userId, resourceType: 'tenant', resourceId: id, ipAddress: req.ip });
    return result;
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  async suspend(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const result = await this.tenantService.updateStatus(id, 'suspended');
    this.auditService.log({ action: 'tenant.suspend', actorId: req.user?.userId, resourceType: 'tenant', resourceId: id, ipAddress: req.ip });
    return result;
  }

  /**
   * Update tenant status
   * PATCH /admin/tenants/:id/status
   */
  @Patch(':id/status')
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStatusDto,
    @Req() req: any,
  ) {
    const result = await this.tenantService.updateStatus(id, dto.status);
    this.auditService.log({
      action: `tenant.status.${dto.status}`,
      actorId: req.user?.userId,
      actorEmail: req.user?.email,
      resourceType: 'tenant',
      resourceId: id,
      details: { status: dto.status },
      ipAddress: req.ip,
    });
    return result;
  }

  /**
   * Update tenant plan
   * PATCH /admin/tenants/:id/plan
   */
  @Patch(':id/plan')
  async updatePlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePlanDto,
    @Req() req: any,
  ) {
    const result = await this.tenantService.updatePlan(id, dto.plan);
    this.auditService.log({
      action: 'tenant.plan.change',
      actorId: req.user?.userId,
      actorEmail: req.user?.email,
      resourceType: 'tenant',
      resourceId: id,
      details: { plan: dto.plan },
      ipAddress: req.ip,
    });
    return result;
  }

  /**
   * Soft delete a tenant
   * DELETE /admin/tenants/:id
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    await this.tenantService.delete(id);
    this.auditService.log({ action: 'tenant.delete', actorId: req.user?.userId, resourceType: 'tenant', resourceId: id, ipAddress: req.ip });
  }

  /**
   * Reset a tenant user's password (admin action)
   * POST /admin/tenants/:id/users/:userId/reset-password
   */
  @Post(':id/users/:userId/reset-password')
  @HttpCode(HttpStatus.OK)
  async resetUserPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: ResetPasswordDto,
    @Req() req: any,
  ) {
    if (!dto.newPassword || dto.newPassword.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters');
    }

    await this.tenantService.resetUserPassword(id, userId, dto.newPassword);

    this.auditService.log({
      action: 'tenant.user.reset_password',
      actorId: req.user?.userId,
      actorEmail: req.user?.email,
      resourceType: 'tenant_user',
      resourceId: userId,
      details: { tenantId: id, userId },
      ipAddress: req.ip,
    });

    return { success: true, message: 'Password reset successfully' };
  }
}
