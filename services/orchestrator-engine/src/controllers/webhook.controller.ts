import { Controller, Post, Get, Put, Delete, Body, Param, Query, Headers, HttpCode, HttpStatus, BadRequestException, NotFoundException } from '@nestjs/common';
import { WebhookService, CreateWebhookEndpointDto, UpdateWebhookEndpointDto, ALL_WEBHOOK_EVENTS } from '../services/webhook.service';
import { WebhookDeliveryService } from '../services/webhook-delivery.service';

/** Webhook endpoint management — CRUD, secret rotation, delivery logs, and testing. */
@Controller('orchestrator/webhooks')
export class WebhookController {
  constructor(
    private readonly webhookService: WebhookService,
    private readonly webhookDeliveryService: WebhookDeliveryService,
  ) {}

  /** POST /orchestrator/webhooks — create a new webhook endpoint. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createEndpoint(
    @Body() dto: CreateWebhookEndpointDto,
    @Headers('x-tenant-id') tenantId: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    if (!dto.url || !dto.url.startsWith('https://')) {
      throw new BadRequestException('url must be a valid HTTPS URL');
    }

    if (!dto.events || dto.events.length === 0) {
      throw new BadRequestException('At least one event type is required');
    }

    // Validate event types
    const invalidEvents = dto.events.filter(e => !ALL_WEBHOOK_EVENTS.includes(e as any));
    if (invalidEvents.length > 0) {
      throw new BadRequestException(`Invalid event types: ${invalidEvents.join(', ')}. Valid types: ${ALL_WEBHOOK_EVENTS.join(', ')}`);
    }

    return this.webhookService.createEndpoint(tenantId, dto);
  }

  /** GET /orchestrator/webhooks — list all webhook endpoints. */
  @Get()
  async listEndpoints(
    @Headers('x-tenant-id') tenantId: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    const endpoints = await this.webhookService.listEndpoints(tenantId);
    // Mask secrets in list response — only show prefix
    return endpoints.map(e => ({
      ...e,
      secret: e.secret.slice(0, 10) + '...',
    }));
  }

  /** GET /orchestrator/webhooks/events/list — list all available event types. */
  @Get('events/list')
  async listEventTypes() {
    return ALL_WEBHOOK_EVENTS;
  }

  /** GET /orchestrator/webhooks/:id — get a single webhook endpoint. */
  @Get(':id')
  async getEndpoint(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    const endpoint = await this.webhookService.getEndpoint(tenantId, id);
    // Mask secret
    return { ...endpoint, secret: endpoint.secret.slice(0, 10) + '...' };
  }

  /** PUT /orchestrator/webhooks/:id — update a webhook endpoint. */
  @Put(':id')
  async updateEndpoint(
    @Param('id') id: string,
    @Body() dto: UpdateWebhookEndpointDto,
    @Headers('x-tenant-id') tenantId: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    if (dto.url && !dto.url.startsWith('https://')) {
      throw new BadRequestException('url must be a valid HTTPS URL');
    }

    if (dto.events) {
      const invalidEvents = dto.events.filter(e => !ALL_WEBHOOK_EVENTS.includes(e as any));
      if (invalidEvents.length > 0) {
        throw new BadRequestException(`Invalid event types: ${invalidEvents.join(', ')}`);
      }
    }

    const endpoint = await this.webhookService.updateEndpoint(tenantId, id, dto);
    return { ...endpoint, secret: endpoint.secret.slice(0, 10) + '...' };
  }

  /** DELETE /orchestrator/webhooks/:id — delete a webhook endpoint. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteEndpoint(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    await this.webhookService.deleteEndpoint(tenantId, id);
  }

  /** POST /orchestrator/webhooks/:id/rotate-secret — rotate the signing secret. */
  @Post(':id/rotate-secret')
  @HttpCode(HttpStatus.OK)
  async rotateSecret(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    return this.webhookService.rotateSecret(tenantId, id);
  }

  /** GET /orchestrator/webhooks/:id/deliveries — list deliveries for an endpoint. */
  @Get(':id/deliveries')
  async listDeliveries(
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Headers('x-tenant-id') tenantId?: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    return this.webhookService.listDeliveries(
      tenantId,
      id,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20
    );
  }

  /** POST /orchestrator/webhooks/:id/test — send a test webhook event. */
  @Post(':id/test')
  @HttpCode(HttpStatus.OK)
  async testEndpoint(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    return this.webhookDeliveryService.sendTestEvent(tenantId, id);
  }

}
