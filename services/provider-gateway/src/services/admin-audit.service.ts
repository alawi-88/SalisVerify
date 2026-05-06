import { Injectable, Logger } from '@nestjs/common';
import { prisma } from '@salis/database';

export interface AuditLogEntry {
  id: string;
  action: string;
  actorId?: string;
  actorEmail?: string;
  resourceType?: string;
  resourceId?: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  createdAt: Date;
}

export interface ListAuditParams {
  action?: string;
  resourceType?: string;
  actorEmail?: string;
  limit?: number;
  offset?: number;
}

@Injectable()
export class AdminAuditService {
  private readonly logger = new Logger(AdminAuditService.name);

  async log(entry: {
    action: string;
    actorId?: string;
    actorEmail?: string;
    resourceType?: string;
    resourceId?: string;
    details?: Record<string, unknown>;
    ipAddress?: string;
  }): Promise<void> {
    try {
      const detailsJson = JSON.stringify(entry.details || {});
      await prisma.$executeRaw`
        INSERT INTO public.admin_audit_logs (action, actor_id, actor_email, resource_type, resource_id, details, ip_address)
        VALUES (
          ${entry.action},
          ${entry.actorId || null}::uuid,
          ${entry.actorEmail || null},
          ${entry.resourceType || null},
          ${entry.resourceId || null},
          ${detailsJson}::jsonb,
          ${entry.ipAddress || null}
        )
      `;
    } catch (err) {
      this.logger.error(`Failed to write audit log: ${(err as Error).message}`);
    }
  }

  async list(params?: ListAuditParams): Promise<{ entries: AuditLogEntry[]; total: number }> {
    const limit = params?.limit || 50;
    const offset = params?.offset || 0;

    // Build WHERE conditions
    const conditions: string[] = [];
    const values: unknown[] = [];
    let paramIdx = 1;

    if (params?.action) {
      conditions.push(`action = $${paramIdx++}`);
      values.push(params.action);
    }
    if (params?.resourceType) {
      conditions.push(`resource_type = $${paramIdx++}`);
      values.push(params.resourceType);
    }
    if (params?.actorEmail) {
      conditions.push(`actor_email ILIKE $${paramIdx++}`);
      values.push(`%${params.actorEmail}%`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countResult = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
      `SELECT COUNT(*) as count FROM public.admin_audit_logs ${whereClause}`,
      ...values,
    );

    const entries = await prisma.$queryRawUnsafe<{
      id: string;
      action: string;
      actor_id: string | null;
      actor_email: string | null;
      resource_type: string | null;
      resource_id: string | null;
      details: Record<string, unknown>;
      ip_address: string | null;
      created_at: Date;
    }[]>(
      `SELECT * FROM public.admin_audit_logs ${whereClause} ORDER BY created_at DESC LIMIT $${paramIdx++} OFFSET $${paramIdx++}`,
      ...values,
      limit,
      offset,
    );

    return {
      entries: entries.map((e) => ({
        id: e.id,
        action: e.action,
        actorId: e.actor_id || undefined,
        actorEmail: e.actor_email || undefined,
        resourceType: e.resource_type || undefined,
        resourceId: e.resource_id || undefined,
        details: e.details || {},
        ipAddress: e.ip_address || undefined,
        createdAt: e.created_at,
      })),
      total: Number(countResult[0]?.count || 0),
    };
  }
}
