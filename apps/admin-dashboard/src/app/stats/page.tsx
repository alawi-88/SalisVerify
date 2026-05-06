'use client';

import { useQuery } from '@tanstack/react-query';
import { adminApi } from '@/lib/api';

export default function PlatformStatsPage() {
  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['platform-stats'],
    queryFn: () => adminApi.stats.getPlatformStats(),
  });

  const { data: providerUsage, isLoading: usageLoading } = useQuery({
    queryKey: ['provider-usage'],
    queryFn: () => adminApi.stats.getProviderUsage(30),
  });

  const { data: health, isLoading: healthLoading } = useQuery({
    queryKey: ['system-health'],
    queryFn: () => adminApi.stats.getSystemHealth(),
    refetchInterval: 30000,
  });

  if (statsLoading) {
    return (
      <div>
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-slate-100">Platform Statistics</h1>
          <p className="text-slate-400 mt-1">Overview of platform usage and performance</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-32 bg-slate-800/50 rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const maxChecks = providerUsage?.length ? Math.max(...providerUsage.map((p) => p.totalChecks), 1) : 1;
  const colors = ['bg-purple-500', 'bg-blue-500', 'bg-green-500', 'bg-yellow-500', 'bg-pink-500', 'bg-cyan-500', 'bg-orange-500'];

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-100">Platform Statistics</h1>
        <p className="text-slate-400 mt-1">Overview of platform usage and performance</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
        <StatCard
          title="Total Verifications"
          value={stats?.totalVerifications.toLocaleString() || '0'}
          icon="📊"
        />
        <StatCard
          title="Today's Verifications"
          value={stats?.todayVerifications.toLocaleString() || '0'}
          icon="📈"
        />
        <StatCard
          title="Active Tenants"
          value={`${stats?.activeTenants || 0}`}
          subtitle={`${stats?.totalTenants || 0} total`}
          icon="🏢"
        />
        <StatCard
          title="Active Providers"
          value={stats?.activeProviders.toString() || '0'}
          icon="🔌"
        />
        <StatCard
          title="Active Workflows"
          value={stats?.activeWorkflows.toString() || '0'}
          subtitle="Across all tenants"
          icon="🔄"
        />
        <StatCard
          title="Avg. Latency"
          value={`${stats?.avgLatencyMs || 0}ms`}
          icon="⚡"
        />
      </div>

      {/* Provider Usage */}
      <div className="bg-slate-800/50 rounded-lg p-6 mb-8 border border-slate-700/50">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">Provider Usage (Last 30 Days)</h2>
        {usageLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-8 bg-slate-700/50 rounded animate-pulse" />
            ))}
          </div>
        ) : providerUsage && providerUsage.length > 0 ? (
          <div className="space-y-4">
            {providerUsage.map((provider, idx) => {
              const percentage = Math.round((provider.totalChecks / maxChecks) * 100);
              const successRate = provider.totalChecks > 0
                ? Math.round((provider.successCount / provider.totalChecks) * 100)
                : 0;
              return (
                <div key={provider.providerCode}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-slate-300">{provider.providerName}</span>
                    <span className="text-slate-400">
                      {provider.totalChecks.toLocaleString()} calls &middot; {successRate}% success &middot; {provider.avgLatencyMs}ms avg
                    </span>
                  </div>
                  <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${colors[idx % colors.length]} rounded-full transition-all duration-500`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-slate-500 text-sm">No provider usage data yet.</p>
        )}
      </div>

      {/* System Health */}
      <div className="bg-slate-800/50 rounded-lg p-6 border border-slate-700/50">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">System Health</h2>
        {healthLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-20 bg-slate-700/50 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {health?.map((svc) => (
              <HealthIndicator
                key={svc.service}
                name={svc.service}
                status={svc.status}
                latency={svc.latencyMs != null ? `${svc.latencyMs}ms` : '-'}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({
  title,
  value,
  subtitle,
  icon,
}: {
  title: string;
  value: string;
  subtitle?: string;
  icon: string;
}) {
  return (
    <div className="bg-slate-800/50 rounded-lg p-6 border border-slate-700/50">
      <div className="flex items-center justify-between mb-2">
        <span className="text-slate-400 text-sm">{title}</span>
        <span className="text-2xl">{icon}</span>
      </div>
      <div className="text-3xl font-bold text-slate-100 mb-1">{value}</div>
      {subtitle && <span className="text-sm text-slate-500">{subtitle}</span>}
    </div>
  );
}

function HealthIndicator({
  name,
  status,
  latency,
}: {
  name: string;
  status: 'healthy' | 'unhealthy' | 'unknown';
  latency: string;
}) {
  const statusConfig = {
    healthy: { color: 'bg-green-500', label: 'Operational' },
    unhealthy: { color: 'bg-red-500', label: 'Down' },
    unknown: { color: 'bg-yellow-500', label: 'Unknown' },
  };
  const config = statusConfig[status];

  return (
    <div className="bg-slate-900/50 rounded-lg p-4">
      <div className="flex items-center gap-2 mb-2">
        <div className={`w-2 h-2 rounded-full ${config.color}`} />
        <span className="text-slate-300 text-sm font-medium">{name}</span>
      </div>
      <div className="text-xs text-slate-500">
        {config.label} {latency !== '-' ? `\u00B7 ${latency}` : ''}
      </div>
    </div>
  );
}
