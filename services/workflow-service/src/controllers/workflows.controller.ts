import {
  Controller, Get, Post, Put, Delete, Body, Param, Headers,
  HttpCode, HttpStatus, Query
} from '@nestjs/common';
import { WorkflowsService } from '../services/workflows.service';
import { CreateWorkflowDto, UpdateWorkflowDto } from '../dto/workflow.dto';

/** Workflow CRUD — list, create, update, activate, archive, delete. */
@Controller('workflows')
export class WorkflowsController {
  constructor(private readonly workflowsService: WorkflowsService) {}

  /** GET /workflows — list all workflows for the tenant. */
  @Get()
  async findAll(@Headers('x-tenant-id') tenantId: string) {
    return this.workflowsService.findAll(tenantId);
  }

  /** GET /workflows/default — retrieve the tenant's default workflow. */
  @Get('default')
  async findDefault(@Headers('x-tenant-id') tenantId: string) {
    const workflow = await this.workflowsService.findDefault(tenantId);
    if (!workflow) {
      return { message: 'No default workflow configured' };
    }
    return workflow;
  }

  /** GET /workflows/by-slug/:slug — look up a workflow by slug within the tenant. */
  @Get('by-slug/:slug')
  async findBySlug(
    @Param('slug') slug: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    const workflow = await this.workflowsService.findBySlug(slug, tenantId);
    if (!workflow) {
      return { message: `Workflow with slug '${slug}' not found` };
    }
    return workflow;
  }

  /** GET /workflows/public/by-slug/:slug — cross-tenant public slug lookup (Salis Apply). */
  @Get('public/by-slug/:slug')
  async findBySlugPublic(@Param('slug') slug: string) {
    const workflow = await this.workflowsService.findBySlugPublic(slug);
    if (!workflow) {
      return { message: `Workflow with slug '${slug}' not found` };
    }
    return workflow;
  }

  /** GET /workflows/:id — retrieve a single workflow by UUID. */
  @Get(':id')
  async findById(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.workflowsService.findById(id, tenantId);
  }

  /** POST /workflows — create a new workflow (draft status). */
  @Post()
  async create(
    @Body() dto: CreateWorkflowDto,
    @Headers('x-tenant-id') tenantId: string,
    @Headers('x-user-id') userId?: string
  ) {
    return this.workflowsService.create(dto, tenantId, userId);
  }

  /** PUT /workflows/:id — full update of workflow definition and metadata. */
  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateWorkflowDto,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.workflowsService.update(id, dto, tenantId);
  }

  /** POST /workflows/:id/activate — move workflow from draft → active. */
  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  async activate(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.workflowsService.activate(id, tenantId);
  }

  /** POST /workflows/:id/archive — move workflow to archived status. */
  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  async archive(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.workflowsService.archive(id, tenantId);
  }

  /** DELETE /workflows/:id — soft-delete a workflow. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    await this.workflowsService.delete(id, tenantId);
  }
}
