import { Controller, Get, Post, Delete, Body, Param, Headers, HttpCode, HttpStatus, BadRequestException } from '@nestjs/common';
import { IsString, IsOptional, IsIn } from 'class-validator';
import { ApiKeyService } from '../services/api-key.service';

class CreateApiKeyDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsIn(['sandbox', 'production'])
  environment?: 'sandbox' | 'production';
}

@Controller('api-keys')
export class ApiKeysController {
  constructor(private readonly apiKeyService: ApiKeyService) {}

  /**
   * List all API keys for the tenant
   * GET /api/v1/api-keys
   */
  @Get()
  async list(@Headers('x-tenant-id') tenantId: string) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header required');
    }
    return this.apiKeyService.list(tenantId);
  }

  /**
   * Create a new API key
   * POST /api/v1/api-keys
   *
   * Returns the full API key only once - it cannot be retrieved again
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateApiKeyDto,
    @Headers('x-tenant-id') tenantId: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header required');
    }
    if (!dto.name) {
      throw new BadRequestException('name is required');
    }

    const result = await this.apiKeyService.create(
      tenantId,
      dto.name,
      dto.environment || 'sandbox'
    );

    return {
      ...result,
      message: 'Store this key securely - it cannot be retrieved again',
    };
  }

  /**
   * Revoke an API key
   * DELETE /api/v1/api-keys/:id
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revoke(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header required');
    }

    await this.apiKeyService.revoke(tenantId, id);
  }
}
