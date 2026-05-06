import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Headers,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FormsService } from '../services/forms.service';
import { CreateFormDto, UpdateFormDto, GetAvailableFieldsDto } from '../dto/form.dto';

@Controller('forms')
export class FormsController {
  constructor(private readonly formsService: FormsService) {}

  /**
   * List all forms for tenant
   */
  @Get()
  async findAll(@Headers('x-tenant-id') tenantId: string) {
    return this.formsService.findAll(tenantId);
  }

  /**
   * Get form by slug within tenant
   */
  @Get('by-slug/:slug')
  async findBySlug(
    @Param('slug') slug: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    const form = await this.formsService.findBySlug(slug, tenantId);
    if (!form) {
      return { message: `Form with slug '${slug}' not found` };
    }
    return form;
  }

  /**
   * Public endpoint - find form by slug across all tenants
   * Used for public form rendering
   * No tenant ID required - searches global registry
   */
  @Get('public/by-slug/:slug')
  async findBySlugPublic(@Param('slug') slug: string) {
    const form = await this.formsService.findBySlugPublic(slug);
    if (!form) {
      return { message: `Form with slug '${slug}' not found` };
    }
    return form;
  }

  /**
   * Get available input fields from workflows
   * Used by form builder to show bindable fields
   */
  @Post('available-fields')
  async getAvailableFields(
    @Body() dto: GetAvailableFieldsDto,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.formsService.getAvailableFields(dto, tenantId);
  }

  /**
   * Get form by ID
   */
  @Get(':id')
  async findById(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.formsService.findById(id, tenantId);
  }

  /**
   * Create a new form
   */
  @Post()
  async create(
    @Body() dto: CreateFormDto,
    @Headers('x-tenant-id') tenantId: string,
    @Headers('x-user-id') userId?: string
  ) {
    return this.formsService.create(dto, tenantId, userId);
  }

  /**
   * Update an existing form
   */
  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateFormDto,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.formsService.update(id, dto, tenantId);
  }

  /**
   * Publish a form (make it publicly accessible)
   */
  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  async publish(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.formsService.publish(id, tenantId);
  }

  /**
   * Unpublish a form (set back to draft)
   */
  @Post(':id/unpublish')
  @HttpCode(HttpStatus.OK)
  async unpublish(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.formsService.unpublish(id, tenantId);
  }

  /**
   * Archive a form
   */
  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  async archive(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.formsService.archive(id, tenantId);
  }

  /**
   * Duplicate a form
   * Creates a copy of the form with a new slug (appends -copy or -copy-N)
   */
  @Post(':id/duplicate')
  @HttpCode(HttpStatus.CREATED)
  async duplicate(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string,
    @Headers('x-user-id') userId?: string
  ) {
    return this.formsService.duplicate(id, tenantId, userId);
  }

  /**
   * Delete a form (soft delete)
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    await this.formsService.delete(id, tenantId);
  }
}
