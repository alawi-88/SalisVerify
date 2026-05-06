import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { FormFlowService } from '../services';
import { CreateFormFlowDto, UpdateFormFlowDto } from '../dto';

/**
 * Form Flow CRUD + submissions API.
 *
 * Endpoints: list, get, create, update, delete, publish/unpublish,
 * duplicate, and submission management. Public slug endpoint does not
 * require authentication.
 */
@Controller('form-flows')
export class FormFlowController {
  private readonly logger = new Logger(FormFlowController.name);

  constructor(private readonly formFlowService: FormFlowService) {}

  /**
   * Extract tenant ID from headers
   */
  private getTenantId(tenantIdHeader: string | undefined): string {
    if (!tenantIdHeader) {
      throw new BadRequestException('x-tenant-id header is required');
    }
    return tenantIdHeader;
  }

  /** GET /form-flows — list all form flows for the tenant. */
  @Get()
  async listFormFlows(@Headers('x-tenant-id') tenantIdHeader: string) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Listing form flows', tenantId });
    return this.formFlowService.listFormFlows(tenantId);
  }

  /** GET /form-flows/public/by-slug/:slug — public cross-tenant slug lookup (no auth). */
  @Get('public/by-slug/:slug')
  async getPublicFormFlowBySlug(@Param('slug') slug: string) {
    this.logger.debug({ message: 'Getting public form flow by slug', slug });
    return this.formFlowService.getPublicFormFlowBySlug(slug);
  }

  /** GET /form-flows/:id — retrieve a single form flow with its full config. */
  @Get(':id')
  async getFormFlow(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Param('id') formFlowId: string,
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Getting form flow', tenantId, formFlowId });
    return this.formFlowService.getFormFlow(tenantId, formFlowId);
  }

  /** POST /form-flows — create a new form flow. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createFormFlow(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Body() dto: CreateFormFlowDto,
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Creating form flow', tenantId, slug: dto.slug });
    return this.formFlowService.createFormFlow(tenantId, dto);
  }

  /** PUT /form-flows/:id — update form flow config and metadata. */
  @Put(':id')
  async updateFormFlow(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Param('id') formFlowId: string,
    @Body() dto: UpdateFormFlowDto,
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Updating form flow', tenantId, formFlowId });
    return this.formFlowService.updateFormFlow(tenantId, formFlowId, dto);
  }

  /** DELETE /form-flows/:id — soft-delete a form flow. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteFormFlow(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Param('id') formFlowId: string,
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Deleting form flow', tenantId, formFlowId });
    await this.formFlowService.deleteFormFlow(tenantId, formFlowId);
  }

  /** POST /form-flows/:id/publish — make the form flow publicly accessible. */
  @Post(':id/publish')
  async publishFormFlow(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Param('id') formFlowId: string,
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Publishing form flow', tenantId, formFlowId });
    return this.formFlowService.setPublished(tenantId, formFlowId, true);
  }

  /** POST /form-flows/:id/unpublish — remove public access. */
  @Post(':id/unpublish')
  async unpublishFormFlow(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Param('id') formFlowId: string,
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Unpublishing form flow', tenantId, formFlowId });
    return this.formFlowService.setPublished(tenantId, formFlowId, false);
  }

  /** POST /form-flows/:id/duplicate — clone a form flow with a new slug. */
  @Post(':id/duplicate')
  async duplicateFormFlow(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Param('id') formFlowId: string,
    @Body() body: { slug: string },
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Duplicating form flow', tenantId, formFlowId, newSlug: body.slug });
    return this.formFlowService.duplicateFormFlow(tenantId, formFlowId, body.slug);
  }

  /** GET /form-flows/submissions/all — paginated list of all submissions for the tenant. */
  @Get('submissions/all')
  async listAllSubmissions(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Query('formFlowId') formFlowId?: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Listing all submissions', tenantId, formFlowId, status });
    return this.formFlowService.listSubmissions(tenantId, {
      formFlowId,
      status,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  /** GET /form-flows/submissions/:submissionId — single submission with full details. */
  @Get('submissions/:submissionId')
  async getSubmission(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Param('submissionId') submissionId: string,
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Getting submission', tenantId, submissionId });
    return this.formFlowService.getSubmission(tenantId, submissionId);
  }

  /** GET /form-flows/:id/submissions — submissions scoped to a single form flow. */
  @Get(':id/submissions')
  async listFormFlowSubmissions(
    @Headers('x-tenant-id') tenantIdHeader: string,
    @Param('id') formFlowId: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const tenantId = this.getTenantId(tenantIdHeader);
    this.logger.debug({ message: 'Listing form flow submissions', tenantId, formFlowId, status });
    return this.formFlowService.listSubmissions(tenantId, {
      formFlowId,
      status,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }
}
