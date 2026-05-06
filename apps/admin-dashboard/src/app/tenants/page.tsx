'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import Link from 'next/link';
import { adminApi, Tenant, TenantListResponse, TenantSummaryStats } from '@/lib/api';

export default function TenantsPage() {
  const queryClient = useQueryClient();
  const [showAddModal, setShowAddModal] = useState(false);
  const [filter, setFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [actionMenuOpen, setActionMenuOpen] = useState<string | null>(null);

  // Fetch tenants with filtering
  const { data: tenantsResponse, isLoading } = useQuery({
    queryKey: ['tenants', filter, search, page],
    queryFn: async () => {
      return adminApi.tenants.list({
        status: filter === 'all' ? undefined : filter,
        search: search || undefined,
        page,
        limit: 20,
      });
    },
  });

  // Fetch summary stats
  const { data: summaryStats } = useQuery({
    queryKey: ['tenants-summary'],
    queryFn: async () => {
      return adminApi.tenants.getSummary();
    },
  });

  // Suspend/Activate mutations
  const suspendMutation = useMutation({
    mutationFn: (id: string) => adminApi.tenants.suspend(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
      queryClient.invalidateQueries({ queryKey: ['tenants-summary'] });
      setActionMenuOpen(null);
    },
  });

  const activateMutation = useMutation({
    mutationFn: (id: string) => adminApi.tenants.activate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
      queryClient.invalidateQueries({ queryKey: ['tenants-summary'] });
      setActionMenuOpen(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.tenants.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
      queryClient.invalidateQueries({ queryKey: ['tenants-summary'] });
      setActionMenuOpen(null);
    },
  });

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      active: 'bg-green-500/20 text-green-400 border border-green-500/30',
      suspended: 'bg-red-500/20 text-red-400 border border-red-500/30',
    };
    return colors[status] || colors.suspended;
  };

  const getPlanColor = (plan: string) => {
    const colors: Record<string, string> = {
      enterprise: 'bg-purple-500/20 text-purple-400 border border-purple-500/30',
      professional: 'bg-blue-500/20 text-blue-400 border border-blue-500/30',
      starter: 'bg-slate-500/20 text-slate-400 border border-slate-500/30',
    };
    return colors[plan] || colors.starter;
  };

  const tenants = tenantsResponse?.items || [];
  const totalPages = tenantsResponse?.totalPages || 1;

  return (
    <div>
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Tenant Management</h1>
          <p className="text-slate-400 mt-1">Manage tenant accounts and their configurations</p>
        </div>
        <button onClick={() => setShowAddModal(true)} className="btn-primary">
          + Add Tenant
        </button>
      </div>

      {/* Stats Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="glass-card bg-gradient-to-br from-purple-500/20 to-purple-600/10">
          <p className="text-purple-300 text-sm">Total Tenants</p>
          <p className="text-3xl font-bold text-slate-100 mt-1">{summaryStats?.total || 0}</p>
        </div>
        <div className="glass-card">
          <p className="text-slate-400 text-sm">Active</p>
          <p className="text-3xl font-bold text-green-400 mt-1">
            {summaryStats?.active || 0}
          </p>
        </div>
        <div className="glass-card">
          <p className="text-slate-400 text-sm">Suspended</p>
          <p className="text-3xl font-bold text-red-400 mt-1">
            {summaryStats?.suspended || 0}
          </p>
        </div>
        <div className="glass-card">
          <p className="text-slate-400 text-sm">By Plan</p>
          <div className="flex gap-2 mt-1">
            {summaryStats?.byPlan && Object.entries(summaryStats.byPlan).map(([plan, count]) => (
              <span key={plan} className="text-sm text-slate-300">
                <span className="capitalize">{plan}</span>: {count}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Search and Filter */}
      <div className="flex flex-col sm:flex-row gap-4 mb-4">
        <input
          type="text"
          placeholder="Search tenants..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="input flex-1"
        />
        <div className="flex gap-2">
          {(['all', 'active', 'suspended'] as const).map((status) => (
            <button
              key={status}
              onClick={() => {
                setFilter(status);
                setPage(1);
              }}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                filter === status
                  ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                  : 'text-slate-400 hover:bg-slate-800/50'
              }`}
            >
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Tenants Table */}
      <div className="glass-card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-700/50">
              <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Tenant</th>
              <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Plan</th>
              <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Users</th>
              <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Verifications</th>
              <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Status</th>
              <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Created</th>
              <th className="text-right py-3 px-4 text-sm font-medium text-slate-400">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  Loading tenants...
                </td>
              </tr>
            ) : tenants.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  No tenants found.
                </td>
              </tr>
            ) : (
              tenants.map((tenant) => (
                <tr key={tenant.id} className="border-b border-slate-700/30 hover:bg-slate-800/30 transition-colors">
                  <td className="py-4 px-4">
                    <Link href={`/tenants/${tenant.id}`} className="block">
                      <div className="font-medium text-slate-100 hover:text-purple-400 transition-colors">
                        {tenant.name}
                      </div>
                      <div className="text-xs text-slate-500 font-mono">{tenant.slug}</div>
                    </Link>
                  </td>
                  <td className="py-4 px-4">
                    <span className={`px-2 py-1 text-xs font-medium rounded capitalize ${getPlanColor(tenant.plan)}`}>
                      {tenant.plan}
                    </span>
                  </td>
                  <td className="py-4 px-4">
                    <span className="text-sm text-slate-400">
                      {tenant.stats?.userCount ?? '-'}
                    </span>
                  </td>
                  <td className="py-4 px-4">
                    <span className="text-sm text-slate-100 font-medium">
                      {tenant.stats?.verificationCount?.toLocaleString() ?? '-'}
                    </span>
                  </td>
                  <td className="py-4 px-4">
                    <span className={`px-2 py-1 text-xs font-medium rounded capitalize ${getStatusColor(tenant.status)}`}>
                      {tenant.status}
                    </span>
                  </td>
                  <td className="py-4 px-4">
                    <span className="text-sm text-slate-500">
                      {new Date(tenant.createdAt).toLocaleDateString()}
                    </span>
                  </td>
                  <td className="py-4 px-4 text-right relative">
                    <div className="flex justify-end gap-2">
                      <Link
                        href={`/tenants/${tenant.id}`}
                        className="text-purple-400 hover:text-purple-300 text-sm font-medium"
                      >
                        View
                      </Link>
                      <div className="relative">
                        <button
                          onClick={() => setActionMenuOpen(actionMenuOpen === tenant.id ? null : tenant.id)}
                          className="text-slate-400 hover:text-slate-300 text-sm font-medium"
                        >
                          More
                        </button>
                        {actionMenuOpen === tenant.id && (
                          <div className="absolute right-0 top-6 z-10 w-40 bg-slate-800 border border-slate-700 rounded-lg shadow-lg py-1">
                            {tenant.status === 'active' ? (
                              <button
                                onClick={() => suspendMutation.mutate(tenant.id)}
                                className="w-full text-left px-4 py-2 text-sm text-red-400 hover:bg-slate-700/50"
                              >
                                Suspend
                              </button>
                            ) : (
                              <button
                                onClick={() => activateMutation.mutate(tenant.id)}
                                className="w-full text-left px-4 py-2 text-sm text-green-400 hover:bg-slate-700/50"
                              >
                                Activate
                              </button>
                            )}
                            <button
                              onClick={() => {
                                if (confirm('Are you sure you want to delete this tenant?')) {
                                  deleteMutation.mutate(tenant.id);
                                }
                              }}
                              className="w-full text-left px-4 py-2 text-sm text-red-400 hover:bg-slate-700/50"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex justify-between items-center px-4 py-3 border-t border-slate-700/50">
            <div className="text-sm text-slate-500">
              Page {page} of {totalPages} ({tenantsResponse?.total || 0} total)
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-3 py-1 text-sm rounded bg-slate-800 text-slate-400 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-3 py-1 text-sm rounded bg-slate-800 text-slate-400 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add Tenant Modal */}
      {showAddModal && (
        <AddTenantModal onClose={() => setShowAddModal(false)} />
      )}
    </div>
  );
}

function AddTenantModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState({
    name: '',
    slug: '',
    plan: 'starter' as 'starter' | 'professional' | 'enterprise',
    adminEmail: '',
    adminName: '',
    adminPassword: '',
  });
  const [error, setError] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: () => adminApi.tenants.create({
      name: formData.name,
      slug: formData.slug || undefined,
      plan: formData.plan,
      adminEmail: formData.adminEmail,
      adminName: formData.adminName,
      adminPassword: formData.adminPassword,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
      queryClient.invalidateQueries({ queryKey: ['tenants-summary'] });
      onClose();
    },
    onError: (err: Error) => {
      setError(err.message);
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (formData.adminPassword.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    createMutation.mutate();
  };

  const generateSlug = (name: string) => {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="glass-card max-w-md w-full mx-4">
        <h3 className="text-lg font-semibold text-slate-100 mb-4">Add New Tenant</h3>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 mb-4">
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Company Name</label>
            <input
              type="text"
              className="input"
              value={formData.name}
              onChange={(e) => setFormData({
                ...formData,
                name: e.target.value,
                slug: generateSlug(e.target.value),
              })}
              placeholder="ACME Lending Co."
              required
            />
          </div>

          <div>
            <label className="label">Tenant Slug</label>
            <input
              type="text"
              className="input font-mono"
              value={formData.slug}
              onChange={(e) => setFormData({ ...formData, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })}
              placeholder="acme-lending"
            />
            <p className="text-xs text-slate-500 mt-1">Auto-generated if left empty</p>
          </div>

          <div>
            <label className="label">Plan</label>
            <select
              className="select"
              value={formData.plan}
              onChange={(e) => setFormData({ ...formData, plan: e.target.value as typeof formData.plan })}
            >
              <option value="starter">Starter</option>
              <option value="professional">Professional</option>
              <option value="enterprise">Enterprise</option>
            </select>
          </div>

          <div>
            <label className="label">Admin Name</label>
            <input
              type="text"
              className="input"
              value={formData.adminName}
              onChange={(e) => setFormData({ ...formData, adminName: e.target.value })}
              placeholder="John Doe"
              required
            />
          </div>

          <div>
            <label className="label">Admin Email</label>
            <input
              type="email"
              className="input"
              value={formData.adminEmail}
              onChange={(e) => setFormData({ ...formData, adminEmail: e.target.value })}
              placeholder="admin@company.com"
              required
            />
          </div>

          <div>
            <label className="label">Admin Password</label>
            <input
              type="password"
              className="input"
              value={formData.adminPassword}
              onChange={(e) => setFormData({ ...formData, adminPassword: e.target.value })}
              placeholder="At least 8 characters"
              required
            />
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={createMutation.isPending || !formData.name || !formData.adminEmail || !formData.adminName || !formData.adminPassword}
            >
              {createMutation.isPending ? 'Creating...' : 'Create Tenant'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
