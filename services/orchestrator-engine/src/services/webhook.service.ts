import { Injectable, Logger, NotFoundException, InternalServerErrorException, OnModuleInit } from '@nestjs/common';
import { prisma, withTenantContext, Prisma } from '@salis/database';
import * as crypto from 'crypto';

/**
 * Retry wrapper for withTenantContext — handles race conditions with the
 * background webhook retry scheduler which shares module-level tenant context.
 */
async function withTenantContextRetry<T>(tenantId: string, fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await withTenantContext(tenantId, fn);
    } catch (err) {
      if (attempt < maxRetries && (err as Error).message?.includes('Cannot switch tenant context')) {
        await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw new Error('Unreachable');
}

export interface WebhookEndpoint {
  id: string;
  url: string;
  description?: string;
  secret: string;
  events: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookDeliveryRecord {
  id: string;
  webhookEndpointId: string;
  eventType: string;
  eventId: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'success' | 'failed' | 'retrying';
  attempts: number;
  lastAttemptAt?: string;
  nextRetryAt?: string;
  responseStatus?: number;
  responseBody?: string;
  errorMessage?: string;
  createdAt: string;
  completedAt?: string;
}

export interface CreateWebhookEndpointDto {
  url: string;
  events: string[];
  description?: string;
}

export interface UpdateWebhookEndpointDto {
  url?: string;
  events?: string[];
  description?: string;
  isActive?: boolean;
}

/** Supported webhook event types. */
export const WEBHOOK_EVENTS = {
  VERIFICATION_COMPLETED: 'verification.completed',
  VERIFICATION_APPROVED: 'verification.approved',
  VERIFICATION_DENIED: 'verification.denied',
  VERIFICATION_REVIEW_REQUIRED: 'verification.review_required',
  VERIFICATION_DECISION_OVERRIDDEN: 'verification.decision_overridden',
} as const;

export const ALL_WEBHOOK_EVENTS = Object.values(WEBHOOK_EVENTS);

@Injectable()
export class WebhookService implements OnModuleInit {
  private readonly logger = new Logger(WebhookService.name);
  /** Track tenants for which tables have been ensured (avoids repeated DDL). */
  private readonly migratedTenants = new Set<string>();

  /**
   * Auto-migrate: ensure webhook tables exist for all active tenants.
   * All statements are idempotent (IF NOT EXISTS).
   */
  async onModuleInit() {
    try {
      const tenants = await prisma.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT id FROM public.tenants WHERE status = 'active'`
      );

      for (const tenant of tenants) {
        await this.ensureTablesExist(tenant.id);
      }
      this.logger.log(`Webhook schema migration completed for ${tenants.length} tenant(s)`);
    } catch (err) {
      this.logger.error(`Webhook auto-migration failed: ${(err as Error).message}`);
    }
  }

  /**
   * Ensure webhook tables exist for a specific tenant. Idempotent —
   * uses an in-memory set to avoid re-running DDL after first success.
   */
  async ensureTablesExist(tenantId: string): Promise<void> {
    if (this.migratedTenants.has(tenantId)) return;

    const schemaName = `tenant_${tenantId.replace(/-/g, '_')}`;
    const schemaNameSafe = tenantId.replace(/-/g, '_');
    try {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "${schemaName}".webhook_endpoints (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          url TEXT NOT NULL,
          description VARCHAR(500),
          secret VARCHAR(200) NOT NULL,
          events TEXT[] NOT NULL DEFAULT '{}',
          is_active BOOLEAN DEFAULT true,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        )
      `);

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "${schemaName}".webhook_deliveries (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          webhook_endpoint_id UUID NOT NULL,
          event_type VARCHAR(100) NOT NULL,
          event_id VARCHAR(100) NOT NULL,
          payload JSONB NOT NULL,
          status VARCHAR(20) NOT NULL DEFAULT 'pending',
          attempts INT DEFAULT 0,
          last_attempt_at TIMESTAMPTZ,
          next_retry_at TIMESTAMPTZ,
          response_status INT,
          response_body TEXT,
          error_message TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          completed_at TIMESTAMPTZ
        )
      `);

      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS idx_${schemaNameSafe}_webhook_del_endpoint
        ON "${schemaName}".webhook_deliveries(webhook_endpoint_id)
      `);

      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS idx_${schemaNameSafe}_webhook_del_status
        ON "${schemaName}".webhook_deliveries(status)
      `);

      this.migratedTenants.add(tenantId);
      this.logger.log(`Webhook tables ready for schema ${schemaName}`);
    } catch (err) {
      this.logger.error(`Webhook migration FAILED for ${schemaName}: ${(err as Error).message}`);
    }
  }

  /** Generate a webhook signing secret. */
  private generateSecret(): string {
    return `whsec_${crypto.randomBytes(32).toString('hex')}`;
  }

  /** Create a new webhook endpoint. Returns the endpoint with the secret visible (one-time). */
  async createEndpoint(tenantId: string, dto: CreateWebhookEndpointDto): Promise<WebhookEndpoint> {
    await this.ensureTablesExist(tenantId);
    const secret = this.generateSecret();
    try {
      return await withTenantContextRetry(tenantId, async () => {
        const rows = await prisma.$queryRaw<any[]>`
          INSERT INTO webhook_endpoints (url, description, secret, events)
          VALUES (${dto.url}, ${dto.description || null}, ${secret}, ${dto.events}::text[])
          RETURNING id, url, description, secret, events, is_active as "isActive",
                    created_at as "createdAt", updated_at as "updatedAt"
        `;
        return this.mapEndpoint(rows[0]);
      });
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`Failed to create webhook endpoint: ${(err as Error).message}`);
      throw new InternalServerErrorException(
        `Failed to create webhook endpoint. Webhook tables may not be initialized — try restarting the service. Details: ${(err as Error).message}`
      );
    }
  }

  /** List all webhook endpoints for a tenant. */
  async listEndpoints(tenantId: string): Promise<WebhookEndpoint[]> {
    await this.ensureTablesExist(tenantId);
    try {
      return await withTenantContextRetry(tenantId, async () => {
        const rows = await prisma.$queryRaw<any[]>`
          SELECT id, url, description, secret, events, is_active as "isActive",
                 created_at as "createdAt", updated_at as "updatedAt"
          FROM webhook_endpoints
          ORDER BY created_at DESC
        `;
        return rows.map(this.mapEndpoint);
      });
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`Failed to list webhook endpoints: ${(err as Error).message}`);
      throw new InternalServerErrorException(
        `Failed to list webhook endpoints. Webhook tables may not be initialized — try restarting the service. Details: ${(err as Error).message}`
      );
    }
  }

  /** Get a single webhook endpoint by ID. */
  async getEndpoint(tenantId: string, id: string): Promise<WebhookEndpoint> {
    await this.ensureTablesExist(tenantId);
    try {
      return await withTenantContextRetry(tenantId, async () => {
        const rows = await prisma.$queryRaw<any[]>`
          SELECT id, url, description, secret, events, is_active as "isActive",
                 created_at as "createdAt", updated_at as "updatedAt"
          FROM webhook_endpoints
          WHERE id = ${id}::uuid
        `;
        if (!rows.length) {
          throw new NotFoundException(`Webhook endpoint ${id} not found`);
        }
        return this.mapEndpoint(rows[0]);
      });
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`Failed to get webhook endpoint ${id}: ${(err as Error).message}`);
      throw new InternalServerErrorException(
        `Failed to get webhook endpoint. Details: ${(err as Error).message}`
      );
    }
  }

  /** Update a webhook endpoint — fully parameterized to prevent SQL injection. */
  async updateEndpoint(tenantId: string, id: string, dto: UpdateWebhookEndpointDto): Promise<WebhookEndpoint> {
    await this.ensureTablesExist(tenantId);
    try {
      return await withTenantContextRetry(tenantId, async () => {
        // Build parameterized SET clause — $1 is always the id
        const params: any[] = [id];
        const sets: string[] = ['updated_at = NOW()'];

        if (dto.url !== undefined) {
          params.push(dto.url);
          sets.push(`url = $${params.length}`);
        }
        if (dto.description !== undefined) {
          params.push(dto.description || '');
          sets.push(`description = $${params.length}`);
        }
        if (dto.events !== undefined) {
          params.push(dto.events);
          sets.push(`events = $${params.length}::text[]`);
        }
        if (dto.isActive !== undefined) {
          params.push(dto.isActive);
          sets.push(`is_active = $${params.length}`);
        }

        const rows = await prisma.$queryRawUnsafe<any[]>(`
          UPDATE webhook_endpoints
          SET ${sets.join(', ')}
          WHERE id = $1::uuid
          RETURNING id, url, description, secret, events, is_active as "isActive",
                    created_at as "createdAt", updated_at as "updatedAt"
        `, ...params);

        if (!rows.length) {
          throw new NotFoundException(`Webhook endpoint ${id} not found`);
        }
        return this.mapEndpoint(rows[0]);
      });
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`Failed to update webhook endpoint ${id}: ${(err as Error).message}`);
      throw new InternalServerErrorException(
        `Failed to update webhook endpoint. Details: ${(err as Error).message}`
      );
    }
  }

  /** Delete a webhook endpoint. */
  async deleteEndpoint(tenantId: string, id: string): Promise<void> {
    await this.ensureTablesExist(tenantId);
    try {
      return await withTenantContextRetry(tenantId, async () => {
        // Delete deliveries first, then the endpoint
        await prisma.$queryRaw`DELETE FROM webhook_deliveries WHERE webhook_endpoint_id = ${id}::uuid`;
        const result = await prisma.$queryRaw<any[]>`DELETE FROM webhook_endpoints WHERE id = ${id}::uuid RETURNING id`;
        if (!result.length) {
          throw new NotFoundException(`Webhook endpoint ${id} not found`);
        }
      });
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`Failed to delete webhook endpoint ${id}: ${(err as Error).message}`);
      throw new InternalServerErrorException(
        `Failed to delete webhook endpoint. Details: ${(err as Error).message}`
      );
    }
  }

  /** Rotate the signing secret for a webhook endpoint. */
  async rotateSecret(tenantId: string, id: string): Promise<{ secret: string }> {
    await this.ensureTablesExist(tenantId);
    const newSecret = this.generateSecret();
    try {
      return await withTenantContextRetry(tenantId, async () => {
        const rows = await prisma.$queryRaw<any[]>`
          UPDATE webhook_endpoints
          SET secret = ${newSecret}, updated_at = NOW()
          WHERE id = ${id}::uuid
          RETURNING id
        `;
        if (!rows.length) {
          throw new NotFoundException(`Webhook endpoint ${id} not found`);
        }
        return { secret: newSecret };
      });
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`Failed to rotate secret for endpoint ${id}: ${(err as Error).message}`);
      throw new InternalServerErrorException(
        `Failed to rotate webhook secret. Details: ${(err as Error).message}`
      );
    }
  }

  /** Find all active endpoints subscribed to a given event type. */
  async findSubscribedEndpoints(tenantId: string, eventType: string): Promise<WebhookEndpoint[]> {
    await this.ensureTablesExist(tenantId).catch(() => { /* non-fatal for event emission */ });
    try {
      return await withTenantContextRetry(tenantId, async () => {
        const rows = await prisma.$queryRaw<any[]>`
          SELECT id, url, description, secret, events, is_active as "isActive",
                 created_at as "createdAt", updated_at as "updatedAt"
          FROM webhook_endpoints
          WHERE is_active = true AND ${eventType} = ANY(events)
        `;
        return rows.map(this.mapEndpoint);
      });
    } catch (err) {
      // Non-fatal for event emission — just return empty
      this.logger.warn(`Failed to find subscribed endpoints (webhook tables may not exist): ${(err as Error).message}`);
      return [];
    }
  }

  /** List deliveries for an endpoint with pagination. */
  async listDeliveries(
    tenantId: string,
    endpointId: string,
    page = 1,
    limit = 20
  ): Promise<{ items: WebhookDeliveryRecord[]; total: number; page: number; limit: number; totalPages: number }> {
    await this.ensureTablesExist(tenantId);
    const offset = (page - 1) * limit;
    try {
      return await withTenantContextRetry(tenantId, async () => {
        const countResult = await prisma.$queryRaw<any[]>`
          SELECT COUNT(*)::int as count FROM webhook_deliveries
          WHERE webhook_endpoint_id = ${endpointId}::uuid
        `;
        const total = countResult[0]?.count || 0;

        const rows = await prisma.$queryRaw<any[]>`
          SELECT id, webhook_endpoint_id as "webhookEndpointId",
                 event_type as "eventType", event_id as "eventId",
                 payload, status, attempts,
                 last_attempt_at as "lastAttemptAt", next_retry_at as "nextRetryAt",
                 response_status as "responseStatus", response_body as "responseBody",
                 error_message as "errorMessage",
                 created_at as "createdAt", completed_at as "completedAt"
          FROM webhook_deliveries
          WHERE webhook_endpoint_id = ${endpointId}::uuid
          ORDER BY created_at DESC
          LIMIT ${limit} OFFSET ${offset}
        `;

        return {
          items: rows.map(this.mapDelivery),
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit) || 1,
        };
      });
    } catch (err) {
      this.logger.error(`Failed to list deliveries for endpoint ${endpointId}: ${(err as Error).message}`);
      throw new InternalServerErrorException(
        `Failed to list webhook deliveries. Details: ${(err as Error).message}`
      );
    }
  }

  private mapEndpoint(row: any): WebhookEndpoint {
    return {
      id: row.id,
      url: row.url,
      description: row.description || undefined,
      secret: row.secret,
      events: Array.isArray(row.events) ? row.events : [],
      isActive: row.isActive ?? row.is_active ?? true,
      createdAt: row.createdAt?.toISOString?.() || row.createdAt || row.created_at,
      updatedAt: row.updatedAt?.toISOString?.() || row.updatedAt || row.updated_at,
    };
  }

  private mapDelivery(row: any): WebhookDeliveryRecord {
    return {
      id: row.id,
      webhookEndpointId: row.webhookEndpointId || row.webhook_endpoint_id,
      eventType: row.eventType || row.event_type,
      eventId: row.eventId || row.event_id,
      payload: row.payload,
      status: row.status,
      attempts: row.attempts || 0,
      lastAttemptAt: row.lastAttemptAt?.toISOString?.() || row.lastAttemptAt || undefined,
      nextRetryAt: row.nextRetryAt?.toISOString?.() || row.nextRetryAt || undefined,
      responseStatus: row.responseStatus || row.response_status || undefined,
      responseBody: row.responseBody || row.response_body || undefined,
      errorMessage: row.errorMessage || row.error_message || undefined,
      createdAt: row.createdAt?.toISOString?.() || row.createdAt || row.created_at,
      completedAt: row.completedAt?.toISOString?.() || row.completedAt || undefined,
    };
  }
}
