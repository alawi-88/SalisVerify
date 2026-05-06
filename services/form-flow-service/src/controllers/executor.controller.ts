import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { ExecutorService } from '../services';
import { SubmitSectionDto } from '../dto';

/**
 * Form Flow Executor Controller
 *
 * Handles form flow execution endpoints for:
 * - Starting submissions
 * - Submitting sections
 * - Getting submission status
 *
 * These endpoints are designed for both:
 * - Public form access (via slug)
 * - Internal/dashboard access (via IDs)
 */
@Controller('form-flows')
export class ExecutorController {
  private readonly logger = new Logger(ExecutorController.name);

  constructor(private readonly executorService: ExecutorService) {}

  /**
   * Extract tenant ID from headers
   */
  private getTenantId(tenantIdHeader: string | undefined): string {
    if (!tenantIdHeader) {
      throw new BadRequestException('x-tenant-id header is required');
    }
    return tenantIdHeader;
  }

  // ============================================================================
  // Public Form Access (by slug) - NO tenant header required
  // Tenant ID is derived from the slug lookup in the global registry
  // ============================================================================

  /**
   * Start a new submission using form slug
   * Used by public form pages - NO AUTH REQUIRED
   * Tenant ID is derived from slug lookup in public.form_flow_slugs
   */
  @Post('public/:slug/start')
  @HttpCode(HttpStatus.CREATED)
  async startSubmissionBySlug(
    @Param('slug') slug: string,
  ) {
    this.logger.debug({ message: 'Starting public submission by slug', slug });
    return this.executorService.startSubmissionBySlug(slug);
  }

  /**
   * Get form flow by slug (public access)
   * Returns only published form flows with minimal data
   * NO AUTH REQUIRED - tenant derived from slug lookup
   */
  @Get('public/:slug')
  async getFormFlowBySlug(
    @Param('slug') slug: string,
  ) {
    this.logger.debug({ message: 'Getting public form flow by slug', slug });
    // Start returns all the needed info for initial render
    return this.executorService.startSubmissionBySlug(slug);
  }

  // ============================================================================
  // Submission Management
  // ============================================================================

  /**
   * Start a new submission using form flow ID
   * Used by dashboard/internal access
   */
  @Post(':id/submissions')
  @HttpCode(HttpStatus.CREATED)
  async startSubmission(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Param('id') formFlowId: string,
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Starting submission', formFlowId, tenantId });
    return this.executorService.startSubmission(tenantId, formFlowId);
  }

  /**
   * Get submission status
   */
  @Get('submissions/:submissionId')
  async getSubmissionStatus(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Param('submissionId') submissionId: string,
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Getting submission status', submissionId, tenantId });
    return this.executorService.getSubmissionStatus(tenantId, submissionId);
  }

  /**
   * Get full submission details (for internal use)
   */
  @Get('submissions/:submissionId/details')
  async getSubmissionDetails(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Param('submissionId') submissionId: string,
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Getting submission details', submissionId, tenantId });
    return this.executorService.getSubmission(tenantId, submissionId);
  }

  /**
   * Submit a section
   * This is the main endpoint for form progression
   */
  @Post('submissions/:submissionId/sections/:sectionId')
  @HttpCode(HttpStatus.OK)
  async submitSection(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Param('submissionId') submissionId: string,
    @Param('sectionId') sectionId: string,
    @Body() body: { data: Record<string, unknown> },
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({
      message: 'Submitting section',
      submissionId,
      sectionId,
      tenantId,
    });

    const dto: SubmitSectionDto = {
      submissionId,
      sectionId,
      data: body.data || {},
    };

    return this.executorService.submitSection(tenantId, dto);
  }
}
