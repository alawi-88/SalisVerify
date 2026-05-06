import { Controller, Post, Get, Patch, Body, Param, Query, Headers, HttpCode, HttpStatus, BadRequestException, NotFoundException } from '@nestjs/common';
import { OrchestratorService, ExecutionResult } from '../services/orchestrator.service';
import { CreateVerificationDto, VerificationService } from '../services/verification.service';

/** Orchestrator API — verification execution, listing, and workflow testing. */
@Controller('orchestrator')
export class OrchestratorController {
  constructor(
    private readonly orchestratorService: OrchestratorService,
    private readonly verificationService: VerificationService
  ) {}

  /** POST /orchestrator/execute — V1 execution with external Decision Engine. */
  @Post('execute')
  @HttpCode(HttpStatus.OK)
  async execute(
    @Body() dto: CreateVerificationDto,
    @Headers('x-tenant-id') tenantId: string
  ): Promise<ExecutionResult> {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    // If no workflow specified, get the default one
    if (!dto.workflowId) {
      const defaultWorkflowId = await this.orchestratorService.getDefaultWorkflowId(tenantId);
      if (!defaultWorkflowId) {
        throw new BadRequestException('No default workflow found. Please specify a workflowId or create a default workflow.');
      }
      dto.workflowId = defaultWorkflowId;
    }

    return this.orchestratorService.execute(dto, tenantId);
  }

  /** POST /orchestrator/execute-v2 — preferred V2 execution with inline step-level rules. */
  @Post('execute-v2')
  @HttpCode(HttpStatus.OK)
  async executeV2(
    @Body() dto: CreateVerificationDto,
    @Headers('x-tenant-id') tenantId: string
  ): Promise<ExecutionResult> {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    if (!dto.workflowId) {
      throw new BadRequestException('workflowId is required');
    }

    // Use V2 execution with inline rule evaluation
    return this.orchestratorService.executeV2(
      {
        workflowId: dto.workflowId,
        externalId: dto.externalId,
        subject: dto.subject,
        metadata: dto.metadata,
      },
      tenantId
    );
  }

  /** POST /orchestrator/execute-by-slug — resolve an endpoint slug then run V2 execution. */
  @Post('execute-by-slug')
  @HttpCode(HttpStatus.OK)
  async executeBySlug(
    @Body() dto: { workflowSlug: string; externalId?: string; subject: any; metadata?: Record<string, unknown> },
    @Headers('x-tenant-id') tenantId: string
  ): Promise<ExecutionResult> {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    if (!dto.workflowSlug) {
      throw new BadRequestException('workflowSlug is required');
    }

    // Look up workflow by slug
    const workflow = await this.orchestratorService.getWorkflowBySlug(dto.workflowSlug, tenantId);
    if (!workflow) {
      throw new NotFoundException(`Workflow with slug '${dto.workflowSlug}' not found`);
    }

    // Use V2 execution with inline rule evaluation for slug-based execution
    return this.orchestratorService.executeV2(
      {
        workflowId: workflow.id,
        externalId: dto.externalId,
        subject: dto.subject,
        metadata: dto.metadata,
      },
      tenantId
    );
  }

  /** GET /orchestrator/verifications — paginated list with optional status/workflowId filters. */
  @Get('verifications')
  async listVerifications(
    @Headers('x-tenant-id') tenantId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('workflowId') workflowId?: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    return this.verificationService.list(tenantId, {
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 20,
      status,
      workflowId,
    });
  }

  /** GET /orchestrator/verifications/:id — single verification with checks + step executions. */
  @Get('verifications/:id')
  async getVerification(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    // Use the combined method that executes all queries in a single tenant context
    return this.verificationService.findByIdWithDetails(id, tenantId);
  }

  /** POST /orchestrator/test — dry-run a workflow (incl. drafts) with real provider calls. */
  @Post('test')
  @HttpCode(HttpStatus.OK)
  async testWorkflow(
    @Body() dto: { workflowId: string; input: Record<string, unknown>; testMode?: boolean },
    @Headers('x-tenant-id') tenantId: string
  ): Promise<any> {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    if (!dto.workflowId) {
      throw new BadRequestException('workflowId is required');
    }

    // Execute workflow in test mode (includes draft workflows)
    return this.orchestratorService.executeTest(dto.workflowId, dto.input, tenantId);
  }

  /** PATCH /orchestrator/verifications/:id/decision — override a review_required verification decision. */
  @Patch('verifications/:id/decision')
  async overrideDecision(
    @Param('id') id: string,
    @Body() dto: { decision: 'approved' | 'denied'; reason: string },
    @Headers('x-tenant-id') tenantId: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-user-name') userName?: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    if (!dto.decision || !['approved', 'denied'].includes(dto.decision)) {
      throw new BadRequestException('decision must be "approved" or "denied"');
    }

    if (!dto.reason || dto.reason.trim().length === 0) {
      throw new BadRequestException('reason is required');
    }

    return this.verificationService.overrideDecision(
      id, tenantId, dto.decision, dto.reason.trim(), userId, userName
    );
  }

  /** GET /orchestrator/verifications/:id/notes — list notes for a verification. */
  @Get('verifications/:id/notes')
  async listNotes(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    return this.verificationService.listNotes(id, tenantId);
  }

  /** POST /orchestrator/verifications/:id/notes — add a note to a verification. */
  @Post('verifications/:id/notes')
  @HttpCode(HttpStatus.CREATED)
  async addNote(
    @Param('id') id: string,
    @Body() dto: { content: string },
    @Headers('x-tenant-id') tenantId: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-user-name') userName?: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    if (!dto.content || dto.content.trim().length === 0) {
      throw new BadRequestException('content is required');
    }

    return this.verificationService.addNote(id, tenantId, dto.content.trim(), userId, userName);
  }

  /**
   * Health check endpoint
   */
  @Get('health')
  health() {
    return { status: 'ok', service: 'orchestrator-engine' };
  }
}
