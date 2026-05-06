import { Injectable, Logger } from '@nestjs/common';
import { prisma } from '@salis/database';

export interface PlatformStats {
  totalVerifications: number;
  todayVerifications: number;
  avgLatencyMs: number;
  activeTenants: number;
  totalTenants: number;
  activeWorkflows: number;
  activeProviders: number;
}

export interface ProviderUsageItem {
  providerCode: string;
  providerName: string;
  totalChecks: number;
  successCount: number;
  failureCount: number;
  avgLatencyMs: number;
}

export interface ServiceHealth {
  service: string;
  status: 'healthy' | 'unhealthy' | 'unknown';
  latencyMs?: number;
}

@Injectable()
export class AdminStatsService {
  private readonly logger = new Logger(AdminStatsService.name);

  async getPlatformStats(): Promise<PlatformStats> {
    // Get tenant list
    const tenants = await prisma.$queryRaw<{ id: string; status: string }[]>`
      SELECT id, status FROM public.tenants WHERE deleted_at IS NULL
    `;

    const activeTenants = tenants.filter((t) => t.status === 'active').length;
    let totalVerifications = 0;
    let todayVerifications = 0;
    let totalLatency = 0;
    let latencyCount = 0;
    let activeWorkflows = 0;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    for (const tenant of tenants) {
      const schema = `tenant_${tenant.id.replace(/-/g, '_')}`;
      try {
        const schemaExists = await prisma.$queryRaw<{ exists: boolean }[]>`
          SELECT EXISTS(SELECT 1 FROM information_schema.schemata WHERE schema_name = ${schema}) as exists
        `;
        if (!schemaExists[0]?.exists) continue;

        // Verification counts
        const counts = await prisma.$queryRawUnsafe<{ total: bigint; today: bigint; avg_latency: number }[]>(
          `SELECT
            COUNT(*) as total,
            COUNT(CASE WHEN created_at >= $1 THEN 1 END) as today,
            COALESCE(AVG(CASE WHEN latency_ms IS NOT NULL THEN latency_ms END), 0) as avg_latency
          FROM "${schema}".verification_checks`,
          todayStart,
        );

        if (counts[0]) {
          totalVerifications += Number(counts[0].total);
          todayVerifications += Number(counts[0].today);
          if (Number(counts[0].avg_latency) > 0) {
            totalLatency += Number(counts[0].avg_latency);
            latencyCount++;
          }
        }

        // Workflow counts
        const wfCounts = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
          `SELECT COUNT(*) as count FROM "${schema}".workflows WHERE status = 'active' AND deleted_at IS NULL`,
        );
        activeWorkflows += Number(wfCounts[0]?.count || 0);
      } catch (err) {
        this.logger.warn(`Failed to query schema ${schema}: ${(err as Error).message}`);
      }
    }

    // Active providers
    const providerCount = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*) as count FROM public.provider_catalog WHERE is_active = true
    `;

    return {
      totalVerifications,
      todayVerifications,
      avgLatencyMs: latencyCount > 0 ? Math.round(totalLatency / latencyCount) : 0,
      activeTenants,
      totalTenants: tenants.length,
      activeWorkflows,
      activeProviders: Number(providerCount[0]?.count || 0),
    };
  }

  async getProviderUsage(days: number = 30): Promise<ProviderUsageItem[]> {
    const tenants = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.tenants WHERE deleted_at IS NULL
    `;

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);

    const usageMap = new Map<string, { totalChecks: number; successCount: number; failureCount: number; totalLatency: number; latencyCount: number }>();

    for (const tenant of tenants) {
      const schema = `tenant_${tenant.id.replace(/-/g, '_')}`;
      try {
        const schemaExists = await prisma.$queryRaw<{ exists: boolean }[]>`
          SELECT EXISTS(SELECT 1 FROM information_schema.schemata WHERE schema_name = ${schema}) as exists
        `;
        if (!schemaExists[0]?.exists) continue;

        const rows = await prisma.$queryRawUnsafe<{ provider_code: string; total: bigint; success: bigint; failure: bigint; avg_latency: number }[]>(
          `SELECT
            provider_code,
            COUNT(*) as total,
            COUNT(CASE WHEN status = 'completed' THEN 1 END) as success,
            COUNT(CASE WHEN status = 'failed' THEN 1 END) as failure,
            COALESCE(AVG(CASE WHEN latency_ms IS NOT NULL THEN latency_ms END), 0) as avg_latency
          FROM "${schema}".verification_checks
          WHERE created_at >= $1
          GROUP BY provider_code`,
          cutoff,
        );

        for (const row of rows) {
          const existing = usageMap.get(row.provider_code) || { totalChecks: 0, successCount: 0, failureCount: 0, totalLatency: 0, latencyCount: 0 };
          existing.totalChecks += Number(row.total);
          existing.successCount += Number(row.success);
          existing.failureCount += Number(row.failure);
          if (Number(row.avg_latency) > 0) {
            existing.totalLatency += Number(row.avg_latency);
            existing.latencyCount++;
          }
          usageMap.set(row.provider_code, existing);
        }
      } catch (err) {
        this.logger.warn(`Failed to query provider usage for schema ${schema}: ${(err as Error).message}`);
      }
    }

    // Enrich with provider names
    const providers = await prisma.$queryRaw<{ code: string; name: string }[]>`
      SELECT code, name FROM public.provider_catalog
    `;
    const nameMap = new Map(providers.map((p) => [p.code, p.name]));

    return Array.from(usageMap.entries()).map(([code, usage]) => ({
      providerCode: code,
      providerName: nameMap.get(code) || code,
      totalChecks: usage.totalChecks,
      successCount: usage.successCount,
      failureCount: usage.failureCount,
      avgLatencyMs: usage.latencyCount > 0 ? Math.round(usage.totalLatency / usage.latencyCount) : 0,
    })).sort((a, b) => b.totalChecks - a.totalChecks);
  }

  async getSystemHealth(): Promise<ServiceHealth[]> {
    const services: ServiceHealth[] = [];

    // Check provider-gateway (self)
    services.push({ service: 'provider-gateway', status: 'healthy', latencyMs: 0 });

    // Check database
    try {
      const start = Date.now();
      await prisma.$queryRaw`SELECT 1`;
      services.push({ service: 'database', status: 'healthy', latencyMs: Date.now() - start });
    } catch {
      services.push({ service: 'database', status: 'unhealthy' });
    }

    // Check other services via HTTP (uses service URLs for production, falls back to localhost for dev)
    const serviceChecks = [
      { name: 'api-gateway', url: `${process.env.API_GATEWAY_URL || `http://localhost:${process.env.API_GATEWAY_PORT || 3000}`}/api/v1/health` },
      { name: 'workflow-service', url: `${process.env.WORKFLOW_SERVICE_URL || `http://localhost:${process.env.WORKFLOW_SERVICE_PORT || 3002}`}/api/v1/health` },
      { name: 'identity-service', url: `${process.env.IDENTITY_SERVICE_URL || `http://localhost:${process.env.IDENTITY_SERVICE_PORT || 3005}`}/api/v1/health` },
      { name: 'form-flow-service', url: `${process.env.FORM_FLOW_SERVICE_URL || `http://localhost:${process.env.FORM_FLOW_SERVICE_PORT || 3006}`}/api/v1/health` },
    ];

    for (const svc of serviceChecks) {
      try {
        const start = Date.now();
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3000);
        const res = await fetch(svc.url, { signal: controller.signal });
        clearTimeout(timeout);
        services.push({
          service: svc.name,
          status: res.ok ? 'healthy' : 'unhealthy',
          latencyMs: Date.now() - start,
        });
      } catch {
        services.push({ service: svc.name, status: 'unhealthy' });
      }
    }

    return services;
  }
}
