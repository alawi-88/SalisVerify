import { Controller, Post, Put, Param, Body, Logger, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { ProviderGatewayService } from '../services/provider-gateway.service';
import { ProviderConfigService } from '../services/provider-config.service';
import { InternalServiceGuard } from '../guards/internal-service.guard';

interface ExecuteCheckDto {
  tenantId: string;
  providerCode: string;
  operation: string;
  input: Record<string, unknown>;
  isByok?: boolean;
  providerConfigId?: string;
}

/**
 * Internal API for orchestrator-to-provider-gateway communication
 * These endpoints are not exposed publicly through the API Gateway.
 * Protected by shared secret (INTERNAL_SERVICE_SECRET).
 */
@Controller('internal')
@UseGuards(InternalServiceGuard)
export class InternalController {
  private readonly logger = new Logger(InternalController.name);

  constructor(
    private readonly providerGatewayService: ProviderGatewayService,
    private readonly providerConfigService: ProviderConfigService,
  ) {}

  /**
   * Execute a provider check
   * Called by the orchestrator engine during workflow execution
   */
  @Post('execute')
  @HttpCode(HttpStatus.OK)
  async executeCheck(@Body() dto: ExecuteCheckDto) {
    this.logger.debug({
      message: 'Internal execute check request',
      providerCode: dto.providerCode,
      operation: dto.operation,
    });

    const result = await this.providerGatewayService.executeCheck({
      tenantId: dto.tenantId,
      providerConfigId: dto.providerConfigId || 'default',
      providerCode: dto.providerCode,
      operation: dto.operation,
      input: dto.input,
      isByok: dto.isByok || false,
    });

    return result;
  }

  /**
   * Check if a provider is available
   */
  @Post('has-provider')
  @HttpCode(HttpStatus.OK)
  async hasProvider(@Body() dto: { providerCode: string }) {
    const hasProvider = this.providerGatewayService.hasProvider(dto.providerCode);
    return { available: hasProvider };
  }

  /**
   * Update a check type's sample response
   * Called by form-flow-service after successful enrichment to keep sample data fresh
   */
  @Put('providers/:code/check-types/:checkType/sample-response')
  @HttpCode(HttpStatus.OK)
  async updateSampleResponse(
    @Param('code') providerCode: string,
    @Param('checkType') checkTypeCode: string,
    @Body() body: { sampleResponse: Record<string, unknown> },
  ) {
    this.logger.debug({
      message: 'Internal sample response update',
      providerCode,
      checkTypeCode,
    });

    try {
      await this.providerConfigService.updateCheckType(providerCode, checkTypeCode, {
        sampleResponse: body.sampleResponse,
      });
      return { success: true };
    } catch (error: any) {
      this.logger.warn({
        message: 'Failed to update sample response',
        providerCode,
        checkTypeCode,
        error: error.message,
      });
      return { success: false, error: error.message };
    }
  }
}
