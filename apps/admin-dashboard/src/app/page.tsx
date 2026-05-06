'use client';

import { useQuery } from '@tanstack/react-query';
import { adminApi } from '@/lib/api';
import Link from 'next/link';

export default function DashboardPage() {
  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['adapter-stats'],
    queryFn: () => adminApi.providers.getStats(),
  });

  const { data: providers, isLoading: providersLoading } = useQuery({
    queryKey: ['providers'],
    queryFn: () => adminApi.providers.list(),
  });

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-100">Admin Dashboard</h1>
        <p className="text-slate-400 mt-1">Platform overview and management</p>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <div className="glass-card">
          <div className="text-sm font-medium text-slate-400">Total Providers</div>
          <div className="text-3xl font-bold text-slate-100 mt-2">
            {statsLoading ? <span className="inline-block h-8 w-12 bg-slate-700 rounded animate-pulse" /> : stats?.totalProviders || 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Registered in catalog
          </div>
        </div>

        <div className="glass-card">
          <div className="text-sm font-medium text-slate-400">Active Providers</div>
          <div className="text-3xl font-bold text-green-400 mt-2">
            {statsLoading ? <span className="inline-block h-8 w-12 bg-slate-700 rounded animate-pulse" /> : stats?.activeProviders || 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Enabled and available
          </div>
        </div>

        <div className="glass-card">
          <div className="text-sm font-medium text-slate-400">API Configured</div>
          <div className="text-3xl font-bold text-purple-400 mt-2">
            {statsLoading ? <span className="inline-block h-8 w-12 bg-slate-700 rounded animate-pulse" /> : stats?.withApiConfig || 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            With API configuration
          </div>
        </div>

        <div className="glass-card">
          <div className="text-sm font-medium text-slate-400">Loaded Adapters</div>
          <div className="text-3xl font-bold text-blue-400 mt-2">
            {statsLoading ? <span className="inline-block h-8 w-12 bg-slate-700 rounded animate-pulse" /> : stats?.loadedAdapters || 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {stats ? `${stats.staticAdapters} static · ${stats.configurableAdapters} configurable` : 'Runtime adapters'}
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        <div className="glass-card">
          <h2 className="text-lg font-semibold text-slate-100 mb-4">Quick Actions</h2>
          <div className="space-y-3">
            <Link href="/providers/new" className="block">
              <button className="btn-primary w-full text-left flex items-center gap-2">
                <span>+</span>
                <span>Add New Provider</span>
              </button>
            </Link>
            <Link href="/providers" className="block">
              <button className="btn-secondary w-full text-left flex items-center gap-2">
                <span>🔌</span>
                <span>Manage Providers</span>
              </button>
            </Link>
            <Link href="/tenants" className="block">
              <button className="btn-secondary w-full text-left flex items-center gap-2">
                <span>🏢</span>
                <span>Manage Tenants</span>
              </button>
            </Link>
          </div>
        </div>

        <div className="glass-card">
          <h2 className="text-lg font-semibold text-slate-100 mb-4">System Status</h2>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-400">Provider Gateway</span>
              <span className="px-2 py-1 text-xs font-medium bg-green-500/20 text-green-400 border border-green-500/30 rounded">
                Healthy
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-400">Vault Connection</span>
              <span className="px-2 py-1 text-xs font-medium bg-green-500/20 text-green-400 border border-green-500/30 rounded">
                Connected
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-400">Last Config Refresh</span>
              <span className="text-sm text-slate-500">
                {stats?.lastRefresh
                  ? new Date(stats.lastRefresh).toLocaleTimeString()
                  : 'Never'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Providers */}
      <div className="glass-card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-slate-100">Provider Catalog</h2>
          <Link href="/providers" className="text-sm text-purple-400 hover:text-purple-300">
            View all
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-700/50">
                <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Provider</th>
                <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Category</th>
                <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Check Types</th>
                <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Status</th>
              </tr>
            </thead>
            <tbody>
              {providersLoading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i} className="border-b border-slate-700/30">
                    <td className="py-3 px-4"><div className="h-5 w-32 bg-slate-700 rounded animate-pulse" /></td>
                    <td className="py-3 px-4"><div className="h-5 w-20 bg-slate-700 rounded animate-pulse" /></td>
                    <td className="py-3 px-4"><div className="h-5 w-16 bg-slate-700 rounded animate-pulse" /></td>
                    <td className="py-3 px-4"><div className="h-5 w-16 bg-slate-700 rounded animate-pulse" /></td>
                  </tr>
                ))
              ) : providers?.slice(0, 5).map((provider) => (
                <tr key={provider.code} className="border-b border-slate-700/30 hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-100">{provider.name}</div>
                    <div className="text-xs text-slate-500">{provider.code}</div>
                  </td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-1 text-xs font-medium bg-slate-700/50 text-slate-300 rounded">
                      {provider.category}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-sm text-slate-400">
                    {provider.checkTypes?.length || 0} types
                  </td>
                  <td className="py-3 px-4">
                    <span className={`px-2 py-1 text-xs font-medium rounded ${
                      provider.isActive
                        ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                        : 'bg-slate-500/20 text-slate-400 border border-slate-500/30'
                    }`}>
                      {provider.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
