import { Controller, Post, Body, Param, Req, HttpCode, HttpStatus, Logger, BadRequestException, NotFoundException, InternalServerErrorException } from '@nestjs/common';
import axios from 'axios';

interface WorkflowTestRequestDto {
  input: Record<string, unknown>;
}

// UUID v4 pattern for validation
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface StepResult {
  stepId: string;
  stepName: string;
  provider: string;
  checkType: string;
  status: 'success' | 'error' | 'skipped';
  duration: number;
  response?: Record<string, unknown>;
  error?: string;
  rulesEvaluated: Array<{
    ruleName: string;
    matched: boolean;
    decision?: string;
    reason?: string;
  }>;
}

interface WorkflowTestResponseDto {
  id: string;
  status: 'completed' | 'failed' | 'partial';
  decision: 'approved' | 'denied' | 'review';
  riskScore?: number;
  executionTime: number;
  steps: StepResult[];
}

/**
 * Workflow Test Controller
 *
 * This controller handles workflow testing from the dashboard.
 * Unlike the verify endpoint, this:
 * - Does not require API key auth (uses tenant middleware)
 * - Is meant for testing workflows before activation
 * - Returns detailed step-by-step results with rule evaluation
 */
@Controller('workflows')
export class WorkflowTestController {
  private readonly logger = new Logger(WorkflowTestController.name);
  private readonly orchestratorUrl: string;
  private readonly workflowServiceUrl: string;

  constructor() {
    this.orchestratorUrl = process.env.ORCHESTRATOR_URL || 'http://localhost:3003';
    this.workflowServiceUrl = process.env.WORKFLOW_SERVICE_URL || 'http://localhost:3002';
  }

  /**
   * Test a workflow with real API calls
   * POST /api/v1/workflows/:id/test
   *
   * This endpoint executes a workflow with real provider API calls
   * and returns detailed results for testing purposes.
   *
   * The :id param can be either:
   * - A workflow UUID (e.g., d660c91a-8fab-4bd2-8d8e-1b22ea06c4ed)
   * - An endpoint slug (e.g., saudi_kyb)
   */
  @Post(':id/test')
  @HttpCode(HttpStatus.OK)
  async testWorkflow(
    @Param('id') workflowIdOrSlug: string,
    @Body() dto: WorkflowTestRequestDto,
    @Req() req: any
  ): Promise<WorkflowTestResponseDto> {
    const tenantId = req.headers['x-tenant-id'];

    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required');
    }

    // Resolve slug to UUID if necessary
    let workflowId = workflowIdOrSlug;
    if (!UUID_REGEX.test(workflowIdOrSlug)) {
      // It's a slug, need to resolve it to a workflow ID
      workflowId = await this.resolveWorkflowSlug(workflowIdOrSlug, tenantId);
    }

    this.logger.log({
      message: 'Workflow test request',
      tenantId,
      workflowIdOrSlug,
      resolvedWorkflowId: workflowId,
      inputKeys: Object.keys(dto.input || {}),
    });

    const startTime = Date.now();

    try {
      // Call the orchestrator's test endpoint
      const response = await axios.post(
        `${this.orchestratorUrl}/api/v1/orchestrator/test`,
        {
          workflowId,
          input: dto.input,
          testMode: true, // Flag to indicate this is a test run
        },
        {
          headers: {
            'x-tenant-id': tenantId,
            'Content-Type': 'application/json',
          },
          timeout: 120000, // 2 minute timeout for test runs
        }
      );

      const executionTime = Date.now() - startTime;
      const responseData = response.data;

      // Handle wrapped response format
      const result = responseData.data || responseData;

      // Transform to test response format
      // Note: result.decision can be a string (from executeTest) or object (from executeV2)
      const decision = typeof result.decision === 'string'
        ? result.decision
        : (result.decision?.decision || result.finalDecision || 'review');
      const riskScore = typeof result.decision === 'object'
        ? result.decision?.riskScore
        : result.riskScore;

      return {
        id: result.id || `test_${Date.now()}`,
        status: result.status || 'completed',
        decision,
        riskScore,
        executionTime,
        steps: (result.checks || result.steps || []).map((step: any) => ({
          stepId: step.stepId,
          stepName: step.stepName || step.name || step.stepId,
          provider: step.providerCode || step.provider,
          checkType: step.checkType,
          status: this.mapStepStatus(step.status),
          duration: step.duration || step.latencyMs || 0,
          response: step.resultData || step.response || step.data,
          error: step.error || step.resultMessage,
          rulesEvaluated: step.rulesEvaluated || [],
        })),
      };

    } catch (error: any) {
      const executionTime = Date.now() - startTime;

      this.logger.error({
        message: 'Workflow test failed',
        tenantId,
        workflowId,
        error: error.message,
        response: error.response?.data,
      });

      // Return a structured error response
      if (error.response?.data) {
        const errorData = error.response.data;
        return {
          id: `test_error_${Date.now()}`,
          status: 'failed',
          decision: 'review',
          executionTime,
          steps: [{
            stepId: 'error',
            stepName: 'Error',
            provider: 'system',
            checkType: 'error',
            status: 'error',
            duration: executionTime,
            error: errorData.message || errorData.errors?.[0]?.message || error.message,
            rulesEvaluated: [],
          }],
        };
      }

      throw error;
    }
  }

  /**
   * Resolve a workflow slug to its UUID
   */
  private async resolveWorkflowSlug(slug: string, tenantId: string): Promise<string> {
    try {
      const response = await axios.get(
        `${this.workflowServiceUrl}/api/v1/workflows/by-slug/${slug}`,
        {
          headers: {
            'x-tenant-id': tenantId,
            'Content-Type': 'application/json',
          },
          timeout: 5000,
        }
      );

      const workflow = response.data.data || response.data;
      if (!workflow || !workflow.id) {
        throw new NotFoundException(`Workflow with slug '${slug}' not found`);
      }

      return workflow.id;
    } catch (error: any) {
      if (error.response?.status === 404) {
        throw new NotFoundException(`Workflow with slug '${slug}' not found`);
      }
      throw new InternalServerErrorException(`Failed to resolve workflow slug '${slug}': ${error.message}`);
    }
  }

  private mapStepStatus(status: string): 'success' | 'error' | 'skipped' {
    switch (status?.toLowerCase()) {
      case 'success':
      case 'completed':
        return 'success';
      case 'error':
      case 'failed':
        return 'error';
      case 'skipped':
        return 'skipped';
      default:
        return 'error';
    }
  }
}
