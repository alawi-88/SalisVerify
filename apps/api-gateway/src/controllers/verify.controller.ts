import { Controller, Post, Get, Body, Param, Req, UseGuards, HttpCode, HttpStatus, Logger, NotFoundException, InternalServerErrorException } from '@nestjs/common';
import { ApiKeyGuard } from '../guards/api-key.guard';
import axios from 'axios';

interface VerifyRequestDto {
  externalId?: string;
  workflowId?: string;
  subject: {
    type: 'individual' | 'business';
    firstName?: string;
    lastName?: string;
    middleName?: string;
    dateOfBirth?: string;
    ssn?: string;
    email?: string;
    phone?: string;
    address?: {
      street?: string;
      city?: string;
      state?: string;
      zip?: string;
      country?: string;
    };
    businessName?: string;
    ein?: string;
  };
  metadata?: Record<string, unknown>;
}

interface VerifyResponseDto {
  id: string;
  externalId?: string;
  status: string;
  decision?: string;
  riskScore?: number;
  riskLevel?: string;
  decisionReasons?: string[];
  checks: Array<{
    stepId: string;
    providerCode: string;
    checkType: string;
    status: string;
    resultCode?: string;
    resultMessage?: string;
  }>;
  createdAt: string;
  completedAt?: string;
}

@Controller('verify')
@UseGuards(ApiKeyGuard)
export class VerifyController {
  private readonly logger = new Logger(VerifyController.name);
  private readonly orchestratorUrl: string;

  constructor() {
    this.orchestratorUrl = process.env.ORCHESTRATOR_URL || 'http://localhost:3003';
  }

  /**
   * Start a new verification
   * POST /api/v1/verify
   *
   * This is the main public API endpoint for running verifications.
   * Requires API key authentication (Bearer sk_xxx)
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  async verify(@Body() dto: VerifyRequestDto, @Req() req: any): Promise<VerifyResponseDto> {
    const tenantId = req.tenantId;
    const environment = req.apiKeyEnvironment;

    this.logger.log({
      message: 'Verification request received',
      tenantId,
      environment,
      externalId: dto.externalId,
      subjectType: dto.subject.type,
    });

    try {
      // Call the orchestrator engine
      const response = await axios.post(
        `${this.orchestratorUrl}/api/v1/orchestrator/execute`,
        {
          externalId: dto.externalId,
          workflowId: dto.workflowId,
          subject: dto.subject,
          metadata: {
            ...dto.metadata,
            environment,
            apiKeyId: req.apiKeyId,
          },
        },
        {
          headers: {
            'x-tenant-id': tenantId,
            'Content-Type': 'application/json',
          },
          timeout: 60000, // 60 second timeout for full workflow
        }
      );

      const response_data = response.data;
      // The orchestrator returns a wrapped response: { success, data: { verification, checks, decision }, meta }
      const result = response_data.data || response_data;

      if (!result.verification) {
        throw new InternalServerErrorException('Orchestrator returned invalid response: missing verification data');
      }

      // Transform to public API format
      return {
        id: result.verification.id,
        externalId: result.verification.externalId,
        status: result.verification.status,
        decision: result.decision?.decision,
        riskScore: result.decision?.riskScore,
        riskLevel: result.decision?.riskLevel,
        decisionReasons: result.decision?.reasons,
        checks: (result.checks || []).map((c: any) => ({
          stepId: c.stepId,
          providerCode: c.providerCode,
          checkType: c.checkType,
          status: c.status,
          resultCode: c.resultCode,
          resultMessage: c.resultMessage,
          data: c.resultData,  // Include result data for transparency
        })),
        createdAt: result.verification.createdAt,
        completedAt: result.verification.completedAt,
      };

    } catch (error: any) {
      this.logger.error({
        message: 'Verification failed',
        tenantId,
        error: error.message,
        response: error.response?.data,
      });

      throw error;
    }
  }

  /**
   * Get verification status/result
   * GET /api/v1/verify/:id
   */
  @Get(':id')
  async getVerification(@Param('id') id: string, @Req() req: any): Promise<VerifyResponseDto> {
    const tenantId = req.tenantId;

    try {
      // Call orchestrator to get verification details
      // For now, we'll call a simple lookup endpoint
      const response = await axios.get(
        `${this.orchestratorUrl}/api/v1/orchestrator/verifications/${id}`,
        {
          headers: {
            'x-tenant-id': tenantId,
          },
          timeout: 5000,
        }
      );

      const response_data = response.data;
      // The orchestrator returns a wrapped response: { success, data: { ... }, meta }
      const result = response_data.data || response_data;

      return {
        id: result.id,
        externalId: result.externalId,
        status: result.status,
        decision: result.finalDecision,
        riskScore: result.riskScore,
        riskLevel: this.getRiskLevel(result.riskScore),
        decisionReasons: result.decisionReasons,
        checks: result.checks || [],
        createdAt: result.createdAt,
        completedAt: result.completedAt,
      };

    } catch (error: any) {
      if (error.response?.status === 404) {
        throw new NotFoundException('Verification not found');
      }
      throw error;
    }
  }

  private getRiskLevel(score: number | null): string {
    if (score === null || score === undefined) return 'unknown';
    if (score <= 30) return 'low';
    if (score <= 60) return 'medium';
    return 'high';
  }
}

/**
 * Workflow-specific verification endpoint
 * Allows calling a specific workflow by its slug
 */
@Controller('workflows')
@UseGuards(ApiKeyGuard)
export class WorkflowVerifyController {
  private readonly logger = new Logger(WorkflowVerifyController.name);
  private readonly orchestratorUrl: string;

  constructor() {
    this.orchestratorUrl = process.env.ORCHESTRATOR_URL || 'http://localhost:3003';
  }

  /**
   * Start a verification using a specific workflow
   * POST /api/v1/workflows/:slug/verify
   *
   * This endpoint allows direct API calls to a specific workflow by its slug.
   * The workflow must have an endpoint_slug configured.
   */
  @Post(':slug/verify')
  @HttpCode(HttpStatus.OK)
  async verifyWithWorkflow(
    @Param('slug') slug: string,
    @Body() dto: Omit<VerifyRequestDto, 'workflowId'>,
    @Req() req: any
  ): Promise<VerifyResponseDto> {
    const tenantId = req.tenantId;
    const environment = req.apiKeyEnvironment;

    this.logger.log({
      message: 'Workflow-specific verification request',
      tenantId,
      workflowSlug: slug,
      environment,
      subjectType: dto.subject.type,
    });

    try {
      // Call the orchestrator with the workflow slug
      // The orchestrator will resolve the slug to a workflow ID
      const response = await axios.post(
        `${this.orchestratorUrl}/api/v1/orchestrator/execute-by-slug`,
        {
          workflowSlug: slug,
          externalId: dto.externalId,
          subject: dto.subject,
          metadata: {
            ...dto.metadata,
            environment,
            apiKeyId: req.apiKeyId,
          },
        },
        {
          headers: {
            'x-tenant-id': tenantId,
            'Content-Type': 'application/json',
          },
          timeout: 60000,
        }
      );

      const response_data = response.data;
      // The orchestrator returns a wrapped response: { success, data: { verification, checks, decision }, meta }
      const result = response_data.data || response_data;

      if (!result.verification) {
        throw new InternalServerErrorException('Orchestrator returned invalid response: missing verification data');
      }

      return {
        id: result.verification.id,
        externalId: result.verification.externalId,
        status: result.verification.status,
        decision: result.decision?.decision,
        riskScore: result.decision?.riskScore,
        riskLevel: result.decision?.riskLevel,
        decisionReasons: result.decision?.reasons,
        checks: (result.checks || []).map((c: any) => ({
          stepId: c.stepId,
          providerCode: c.providerCode,
          checkType: c.checkType,
          status: c.status,
          resultCode: c.resultCode,
          resultMessage: c.resultMessage,
          data: c.resultData,  // Include result data for transparency
        })),
        createdAt: result.verification.createdAt,
        completedAt: result.verification.completedAt,
      };

    } catch (error: any) {
      this.logger.error({
        message: 'Workflow verification failed',
        tenantId,
        workflowSlug: slug,
        error: error.message,
        response: error.response?.data,
      });

      if (error.response?.status === 404) {
        throw new NotFoundException(`Workflow '${slug}' not found`);
      }

      throw error;
    }
  }
}
