import { Injectable, Logger } from '@nestjs/common';
import { prisma, withTenantContext, Prisma } from '@salis/database';
import { WebhookService, WEBHOOK_EVENTS } from './webhook.service';
import { DistributedLockService } from './distributed-lock.service';
import axios from 'axios';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';

/**
 * Retry wrapper for withTenantContext — handles race conditions with the
 * background retry scheduler which shares module-level tenant context.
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

/** Retry backoff schedule (in seconds): attempt 1 → 60s, 2 → 300s, 3 → 1800s. */
const RETRY_BACKOFF = [60, 300, 1800];
const MAX_ATTEMPTS = 3;
const DELIVERY_TIMEOUT_MS = 10000; // 10 second timeout per webhook delivery

@Injectable()
export class WebhookDeliveryService {
  private readonly logger = new Logger(WebhookDeliveryService.name);
  private retryInterval: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly webhookService: WebhookService,
    private readonly lock: DistributedLockService,
  ) {
    // Start retry scheduler (every 30 seconds)
    this.retryInterval = setInterval(() => {
      this.retryFailedDeliveries().catch(err => {
        this.logger.warn(`Retry scheduler error: ${(err as Error).message}`);
      });
    }, 30000);
  }

  /**
   * Emit a webhook event for a verification. Finds all subscribed endpoints
   * and dispatches deliveries asynchronously (non-blocking).
   */
  async emitEvent(
    tenantId: string,
    eventType: string,
    verificationData: Record<string, unknown>
  ): Promise<void> {
    try {
      const endpoints = await this.webhookService.findSubscribedEndpoints(tenantId, eventType);

      if (endpoints.length === 0) {
        this.logger.debug(`No webhook endpoints subscribed to ${eventType} for tenant ${tenantId}`);
        return;
      }

      const eventId = `evt_${uuidv4().replace(/-/g, '')}`;
      const payload = {
        id: eventId,
        type: eventType,
        created: new Date().toISOString(),
        data: {
          object: verificationData,
        },
      };

      this.logger.log(`Emitting ${eventType} to ${endpoints.length} endpoint(s) for tenant ${tenantId}`);

      // Create delivery records and dispatch in parallel
      for (const endpoint of endpoints) {
        try {
          // Create the delivery record
          const deliveryId = await this.createDeliveryRecord(
            tenantId,
            endpoint.id,
            eventType,
            eventId,
            payload
          );

          // Dispatch immediately (non-blocking)
          this.deliverWebhook(tenantId, deliveryId, endpoint.url, endpoint.secret, payload).catch(err => {
            this.logger.warn(`Webhook delivery failed for ${deliveryId}: ${(err as Error).message}`);
          });
        } catch (err) {
          this.logger.error(`Failed to create webhook delivery for endpoint ${endpoint.id}: ${(err as Error).message}`);
        }
      }
    } catch (err) {
      this.logger.error(`Failed to emit webhook event ${eventType}: ${(err as Error).message}`);
    }
  }

  /**
   * Send a test event to a specific endpoint.
   */
  async sendTestEvent(tenantId: string, endpointId: string): Promise<{ success: boolean; statusCode?: number; error?: string }> {
    const endpoint = await this.webhookService.getEndpoint(tenantId, endpointId);

    const eventId = `evt_test_${uuidv4().replace(/-/g, '')}`;
    const payload = {
      id: eventId,
      type: 'webhook.test',
      created: new Date().toISOString(),
      data: {
        object: {
          message: 'This is a test webhook event from Salis.',
          timestamp: new Date().toISOString(),
        },
      },
    };

    try {
      const signature = this.computeSignature(JSON.stringify(payload), endpoint.secret);
      const response = await axios.post(endpoint.url, payload, {
        headers: {
          'Content-Type': 'application/json',
          'X-Salis-Signature': `sha256=${signature}`,
          'X-Salis-Event': 'webhook.test',
          'X-Salis-Delivery': eventId,
        },
        timeout: DELIVERY_TIMEOUT_MS,
        validateStatus: () => true,
      });

      return {
        success: response.status >= 200 && response.status < 300,
        statusCode: response.status,
        error: response.status >= 400 ? `HTTP ${response.status}` : undefined,
      };
    } catch (err) {
      return {
        success: false,
        error: (err as Error).message,
      };
    }
  }

  /** Create a delivery record in the database. */
  private async createDeliveryRecord(
    tenantId: string,
    endpointId: string,
    eventType: string,
    eventId: string,
    payload: Record<string, unknown>
  ): Promise<string> {
    return withTenantContextRetry(tenantId, async () => {
      const rows = await prisma.$queryRaw<any[]>`
        INSERT INTO webhook_deliveries (webhook_endpoint_id, event_type, event_id, payload, status)
        VALUES (${endpointId}::uuid, ${eventType}, ${eventId}, ${JSON.stringify(payload)}::jsonb, 'pending')
        RETURNING id
      `;
      return rows[0].id;
    });
  }

  /** Deliver a webhook — POST to the endpoint URL with HMAC signature. */
  private async deliverWebhook(
    tenantId: string,
    deliveryId: string,
    url: string,
    secret: string,
    payload: Record<string, unknown>
  ): Promise<void> {
    const payloadString = JSON.stringify(payload);
    const signature = this.computeSignature(payloadString, secret);
    const eventType = (payload as any).type || 'unknown';
    const eventId = (payload as any).id || deliveryId;

    try {
      const response = await axios.post(url, payload, {
        headers: {
          'Content-Type': 'application/json',
          'X-Salis-Signature': `sha256=${signature}`,
          'X-Salis-Event': eventType,
          'X-Salis-Delivery': deliveryId,
        },
        timeout: DELIVERY_TIMEOUT_MS,
        validateStatus: () => true, // Don't throw on non-2xx
      });

      if (response.status >= 200 && response.status < 300) {
        // Success
        await this.updateDeliveryStatus(tenantId, deliveryId, {
          status: 'success',
          responseStatus: response.status,
          responseBody: typeof response.data === 'string' ? response.data.slice(0, 1000) : JSON.stringify(response.data).slice(0, 1000),
          completedAt: true,
        });
        this.logger.log(`Webhook delivered successfully: ${deliveryId} → ${url} (${response.status})`);
      } else {
        // Non-2xx response — schedule retry
        await this.handleFailedDelivery(tenantId, deliveryId, `HTTP ${response.status}`, response.status);
      }
    } catch (err) {
      // Network error — schedule retry
      await this.handleFailedDelivery(tenantId, deliveryId, (err as Error).message);
    }
  }

  /** Handle a failed delivery — increment attempts, schedule retry or mark failed. */
  private async handleFailedDelivery(
    tenantId: string,
    deliveryId: string,
    errorMessage: string,
    responseStatus?: number
  ): Promise<void> {
    await withTenantContextRetry(tenantId, async () => {
      // Get current attempt count
      const rows = await prisma.$queryRaw<any[]>`
        SELECT attempts FROM webhook_deliveries WHERE id = ${deliveryId}::uuid
      `;

      if (!rows.length) return;

      const currentAttempts = (rows[0].attempts || 0) + 1;

      if (currentAttempts >= MAX_ATTEMPTS) {
        // Max retries reached — mark as failed
        await this.updateDeliveryStatus(tenantId, deliveryId, {
          status: 'failed',
          attempts: currentAttempts,
          errorMessage,
          responseStatus,
          completedAt: true,
        });
        this.logger.warn(`Webhook delivery permanently failed after ${currentAttempts} attempts: ${deliveryId}`);
      } else {
        // Schedule retry with exponential backoff
        const backoffSeconds = RETRY_BACKOFF[currentAttempts - 1] || 1800;
        await this.updateDeliveryStatus(tenantId, deliveryId, {
          status: 'retrying',
          attempts: currentAttempts,
          errorMessage,
          responseStatus,
          nextRetryAt: backoffSeconds,
        });
        this.logger.warn(`Webhook delivery failed (attempt ${currentAttempts}/${MAX_ATTEMPTS}), retrying in ${backoffSeconds}s: ${deliveryId}`);
      }
    });
  }

  /** Update a delivery record's status — fully parameterized to prevent SQL injection. */
  private async updateDeliveryStatus(
    tenantId: string,
    deliveryId: string,
    update: {
      status: string;
      attempts?: number;
      responseStatus?: number;
      responseBody?: string;
      errorMessage?: string;
      completedAt?: boolean;
      nextRetryAt?: number; // seconds from now
    }
  ): Promise<void> {
    await withTenantContextRetry(tenantId, async () => {
      // Build parameterized SET clause — $1 is always the delivery id
      const params: any[] = [deliveryId];
      const sets: string[] = ['last_attempt_at = NOW()'];

      // Status (always set)
      params.push(update.status);
      sets.push(`status = $${params.length}`);

      if (update.attempts !== undefined) {
        params.push(update.attempts);
        sets.push(`attempts = $${params.length}`);
      }
      if (update.responseStatus !== undefined) {
        params.push(update.responseStatus);
        sets.push(`response_status = $${params.length}`);
      }
      if (update.responseBody !== undefined) {
        params.push(update.responseBody.slice(0, 2000));
        sets.push(`response_body = $${params.length}`);
      }
      if (update.errorMessage !== undefined) {
        params.push(update.errorMessage.slice(0, 2000));
        sets.push(`error_message = $${params.length}`);
      }
      if (update.completedAt) {
        sets.push('completed_at = NOW()');
      }
      if (update.nextRetryAt !== undefined) {
        params.push(update.nextRetryAt);
        sets.push(`next_retry_at = NOW() + CAST($${params.length} || ' seconds' AS INTERVAL)`);
      }

      await prisma.$queryRawUnsafe(`
        UPDATE webhook_deliveries SET ${sets.join(', ')} WHERE id = $1::uuid
      `, ...params);
    });
  }

  /**
   * Retry scheduler: find all pending retries across all tenants and deliver them.
   *
   * Wrapped in a distributed lock so that when orchestrator-engine scales
   * horizontally, only one instance runs the retry cycle at a time.
   * Without this, N instances would each fetch and redeliver the same rows
   * on every interval, producing up to N duplicate webhook deliveries per event.
   *
   * Lock TTL (25s) is shorter than the scheduler interval (30s) so a crashed
   * holder's lock naturally expires before the next cycle.
   */
  private async retryFailedDeliveries(): Promise<void> {
    const result = await this.lock.withLock('webhook-retry:scheduler', 25, async () => {
      return this.retryFailedDeliveriesLocked();
    });
    if (result === null) {
      this.logger.debug('Retry scheduler skipped — another instance holds the lock');
    }
  }

  /** Actual retry work — runs only when we hold the scheduler lock. */
  private async retryFailedDeliveriesLocked(): Promise<void> {
    try {
      const tenants = await prisma.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT id FROM public.tenants WHERE status = 'active'`
      );

      for (const tenant of tenants) {
        const tenantId = tenant.id;
        try {
          const deliveries = await withTenantContextRetry(tenantId, async () => {
            return prisma.$queryRaw<any[]>`
              SELECT d.id, d.payload, d.event_type as "eventType",
                     e.url, e.secret
              FROM webhook_deliveries d
              JOIN webhook_endpoints e ON e.id = d.webhook_endpoint_id
              WHERE d.status = 'retrying'
                AND d.next_retry_at <= NOW()
                AND e.is_active = true
              LIMIT 10
            `;
          });

          for (const delivery of deliveries) {
            this.deliverWebhook(
              tenantId,
              delivery.id,
              delivery.url,
              delivery.secret,
              typeof delivery.payload === 'string' ? JSON.parse(delivery.payload) : delivery.payload
            ).catch(err => {
              this.logger.warn(`Retry delivery failed for ${delivery.id}: ${(err as Error).message}`);
            });
          }
        } catch {
          // Tenant might not have webhook tables yet — skip silently
        }
      }
    } catch (err) {
      this.logger.warn(`Retry scheduler error: ${(err as Error).message}`);
    }
  }

  /** Compute HMAC-SHA256 signature for a payload. */
  private computeSignature(payload: string, secret: string): string {
    return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
  }
}
