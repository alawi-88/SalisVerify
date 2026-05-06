'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { adminApi, Tenant, TenantDetailedStats } from '@/lib/api';

export default function TenantDetailPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const tenantId = params.id as string;
  const [showEditModal, setShowEditModal] = useState(false);
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [resetPasswordUser, setResetPasswordUser] = useState<{ id: string; name: string; email: string } | null>(null);

  // Fetch tenant details
  const { data: tenant, isLoading, error } = useQuery({
    queryKey: ['tenant', tenantId],
    queryFn: () => adminApi.tenants.get(tenantId),
  });

  // Fetch detailed stats separately (richer data)
  const { data: detailedStats } = useQuery({
    queryKey: ['tenant-detailed-stats', tenantId],
    queryFn: () => adminApi.tenants.getDetailedStats(tenantId),
    enabled: !!tenant,
  });

  // Status mutations
  const suspendMutation = useMutation({
    mutationFn: () => adminApi.tenants.suspend(tenantId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
    },
  });

  const activateMutation = useMutation({
    mutationFn: () => adminApi.tenants.activate(tenantId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => adminApi.tenants.delete(tenantId),
    onSuccess: () => {
      router.push('/tenants');
    },
  });

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      active: 'bg-green-500/20 text-green-400 border border-green-500/30',
      suspended: 'bg-red-500/20 text-red-400 border border-red-500/30',
      completed: 'bg-green-500/20 text-green-400 border border-green-500/30',
      failed: 'bg-red-500/20 text-red-400 border border-red-500/30',
      pending: 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30',
      published: 'bg-green-500/20 text-green-400 border border-green-500/30',
      draft: 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30',
      archived: 'bg-slate-500/20 text-slate-400 border border-slate-500/30',
    };
    return colors[status] || 'bg-slate-500/20 text-slate-400 border border-slate-500/30';
  };

  const getPlanColor = (plan: string) => {
    const colors: Record<string, string> = {
      enterprise: 'bg-purple-500/20 text-purple-400 border border-purple-500/30',
      professional: 'bg-blue-500/20 text-blue-400 border border-blue-500/30',
      starter: 'bg-slate-500/20 text-slate-400 border border-slate-500/30',
    };
    return colors[plan] || colors.starter;
  };

  const getRoleLabel = (role: string) => {
    const labels: Record<string, string> = {
      tenant_owner: 'Owner',
      tenant_admin: 'Admin',
      tenant_user: 'User',
    };
    return labels[role] || role;
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
      </div>
    );
  }

  if (error || !tenant) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <div className="text-red-400 mb-4">Failed to load tenant</div>
        <Link href="/tenants" className="text-purple-400 hover:text-purple-300">
          Back to Tenants
        </Link>
      </div>
    );
  }

  const stats = detailedStats || tenant.stats;

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-4">
          <Link href="/tenants" className="text-slate-400 hover:text-slate-300">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-100">{tenant.name}</h1>
              <span className={`px-2 py-1 text-xs font-medium rounded capitalize ${getStatusColor(tenant.status)}`}>
                {tenant.status}
              </span>
              <span className={`px-2 py-1 text-xs font-medium rounded capitalize ${getPlanColor(tenant.plan)}`}>
                {tenant.plan}
              </span>
            </div>
            <p className="text-slate-500 font-mono text-sm mt-1">{tenant.slug}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setShowEditModal(true)} className="btn-secondary">
            Edit
          </button>
          <button onClick={() => setShowPlanModal(true)} className="btn-secondary">
            Change Plan
          </button>
          {tenant.status === 'active' ? (
            <button
              onClick={() => suspendMutation.mutate()}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30"
              disabled={suspendMutation.isPending}
            >
              {suspendMutation.isPending ? 'Suspending...' : 'Suspend'}
            </button>
          ) : (
            <button
              onClick={() => activateMutation.mutate()}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-green-500/20 text-green-400 border border-green-500/30 hover:bg-green-500/30"
              disabled={activateMutation.isPending}
            >
              {activateMutation.isPending ? 'Activating...' : 'Activate'}
            </button>
          )}
        </div>
      </div>

      {/* Stats Cards — 6 cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
        <div className="glass-card">
          <p className="text-slate-400 text-sm">Users</p>
          <p className="text-2xl sm:text-3xl font-bold text-slate-100 mt-1">{stats?.userCount ?? 0}</p>
        </div>
        <div className="glass-card">
          <p className="text-slate-400 text-sm">Workflows</p>
          <p className="text-2xl sm:text-3xl font-bold text-slate-100 mt-1">{stats?.workflowCount ?? 0}</p>
        </div>
        <div className="glass-card">
          <p className="text-slate-400 text-sm">Verifications</p>
          <p className="text-2xl sm:text-3xl font-bold text-purple-400 mt-1">{stats?.verificationCount?.toLocaleString() ?? 0}</p>
        </div>
        <div className="glass-card">
          <p className="text-slate-400 text-sm">Forms</p>
          <p className="text-2xl sm:text-3xl font-bold text-blue-400 mt-1">{(stats?.formCount ?? 0) + (stats?.formFlowCount ?? 0)}</p>
        </div>
        <div className="glass-card">
          <p className="text-slate-400 text-sm">API Keys</p>
          <p className="text-2xl sm:text-3xl font-bold text-slate-100 mt-1">{stats?.apiKeyCount ?? 0}</p>
        </div>
        <div className="glass-card">
          <p className="text-slate-400 text-sm">Success Rate</p>
          <p className={`text-2xl sm:text-3xl font-bold mt-1 ${
            (detailedStats?.successRate ?? 0) >= 80 ? 'text-green-400' :
            (detailedStats?.successRate ?? 0) >= 50 ? 'text-yellow-400' : 'text-red-400'
          }`}>
            {detailedStats?.successRate ?? 0}%
          </p>
        </div>
      </div>

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {/* Tenant Information */}
        <div className="glass-card">
          <h2 className="text-lg font-semibold text-slate-100 mb-4">Tenant Information</h2>
          <dl className="space-y-3">
            <div className="flex justify-between">
              <dt className="text-slate-400">ID</dt>
              <dd className="text-slate-300 font-mono text-sm">{tenant.id}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Slug</dt>
              <dd className="text-slate-100 font-mono">{tenant.slug}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Plan</dt>
              <dd>
                <span className={`px-2 py-1 text-xs font-medium rounded capitalize ${getPlanColor(tenant.plan)}`}>
                  {tenant.plan}
                </span>
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Status</dt>
              <dd>
                <span className={`px-2 py-1 text-xs font-medium rounded capitalize ${getStatusColor(tenant.status)}`}>
                  {tenant.status}
                </span>
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Created</dt>
              <dd className="text-slate-100">{new Date(tenant.createdAt).toLocaleDateString()}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Last Updated</dt>
              <dd className="text-slate-100">{new Date(tenant.updatedAt).toLocaleDateString()}</dd>
            </div>
            {stats?.lastVerificationAt && (
              <div className="flex justify-between">
                <dt className="text-slate-400">Last Verification</dt>
                <dd className="text-slate-100">{new Date(stats.lastVerificationAt).toLocaleString()}</dd>
              </div>
            )}
          </dl>
        </div>

        {/* Provider Usage */}
        <div className="glass-card">
          <h2 className="text-lg font-semibold text-slate-100 mb-4">Provider Usage</h2>
          {detailedStats?.providerBreakdown && detailedStats.providerBreakdown.length > 0 ? (
            <div className="space-y-3">
              {detailedStats.providerBreakdown.map((provider) => {
                const successPct = provider.total > 0 ? Math.round((provider.success / provider.total) * 100) : 0;
                return (
                  <div key={provider.providerCode}>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-sm text-slate-300 font-mono">{provider.providerCode}</span>
                      <span className="text-xs text-slate-500">
                        {provider.total} checks · {successPct}% success
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-700/50 rounded-full overflow-hidden">
                      <div className="h-full flex">
                        <div
                          className="bg-green-500/70 h-full"
                          style={{ width: `${provider.total > 0 ? (provider.success / provider.total) * 100 : 0}%` }}
                        />
                        <div
                          className="bg-red-500/70 h-full"
                          style={{ width: `${provider.total > 0 ? (provider.failed / provider.total) * 100 : 0}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-slate-500 text-sm">No provider usage data yet</p>
          )}
        </div>

        {/* Team Members */}
        <div className="glass-card overflow-x-auto">
          <h2 className="text-lg font-semibold text-slate-100 mb-4">Team Members</h2>
          {detailedStats?.teamMembers && detailedStats.teamMembers.length > 0 ? (
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-700/50">
                  <th className="text-left py-2 text-xs font-medium text-slate-500">Name</th>
                  <th className="text-left py-2 text-xs font-medium text-slate-500">Email</th>
                  <th className="text-left py-2 text-xs font-medium text-slate-500">Role</th>
                  <th className="text-left py-2 text-xs font-medium text-slate-500">Joined</th>
                  <th className="text-right py-2 text-xs font-medium text-slate-500">Actions</th>
                </tr>
              </thead>
              <tbody>
                {detailedStats.teamMembers.map((member) => (
                  <tr key={member.id} className="border-b border-slate-700/20">
                    <td className="py-2 text-sm text-slate-200">{member.name}</td>
                    <td className="py-2 text-sm text-slate-400 font-mono">{member.email}</td>
                    <td className="py-2">
                      <span className="px-2 py-0.5 text-xs font-medium rounded bg-purple-500/20 text-purple-400">
                        {getRoleLabel(member.role)}
                      </span>
                    </td>
                    <td className="py-2 text-sm text-slate-500">
                      {new Date(member.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        onClick={() => setResetPasswordUser({ id: member.id, name: member.name, email: member.email })}
                        className="text-xs text-purple-400 hover:text-purple-300 transition-colors"
                      >
                        Reset Password
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-slate-500 text-sm">No team members</p>
          )}
        </div>

        {/* Recent Verifications */}
        <div className="glass-card overflow-x-auto">
          <h2 className="text-lg font-semibold text-slate-100 mb-4">Recent Verifications</h2>
          {detailedStats?.recentVerifications && detailedStats.recentVerifications.length > 0 ? (
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-700/50">
                  <th className="text-left py-2 text-xs font-medium text-slate-500">Provider</th>
                  <th className="text-left py-2 text-xs font-medium text-slate-500">Status</th>
                  <th className="text-right py-2 text-xs font-medium text-slate-500">Date</th>
                </tr>
              </thead>
              <tbody>
                {detailedStats.recentVerifications.map((v) => (
                  <tr key={v.id} className="border-b border-slate-700/20">
                    <td className="py-2 text-sm text-slate-300 font-mono">{v.providerCode}</td>
                    <td className="py-2">
                      <span className={`px-2 py-0.5 text-xs font-medium rounded capitalize ${getStatusColor(v.status)}`}>
                        {v.status}
                      </span>
                    </td>
                    <td className="py-2 text-sm text-slate-500 text-right">
                      {new Date(v.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-slate-500 text-sm">No verifications yet</p>
          )}
        </div>
      </div>

      {/* Active Workflows — full width */}
      <div className="glass-card mb-6 overflow-x-auto">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">Workflows</h2>
        {detailedStats?.activeWorkflows && detailedStats.activeWorkflows.length > 0 ? (
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-700/50">
                <th className="text-left py-2 text-sm font-medium text-slate-400">Name</th>
                <th className="text-left py-2 text-sm font-medium text-slate-400">Status</th>
                <th className="text-right py-2 text-sm font-medium text-slate-400">Created</th>
              </tr>
            </thead>
            <tbody>
              {detailedStats.activeWorkflows.map((wf) => (
                <tr key={wf.id} className="border-b border-slate-700/20">
                  <td className="py-3 text-sm text-slate-200">{wf.name}</td>
                  <td className="py-3">
                    <span className={`px-2 py-0.5 text-xs font-medium rounded capitalize ${getStatusColor(wf.status)}`}>
                      {wf.status}
                    </span>
                  </td>
                  <td className="py-3 text-sm text-slate-500 text-right">
                    {new Date(wf.createdAt).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-slate-500 text-sm">No workflows configured</p>
        )}
      </div>

      {/* Form Flows — full width */}
      <div className="glass-card mb-6 overflow-x-auto">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">Forms</h2>
        {detailedStats?.formFlows && detailedStats.formFlows.length > 0 ? (
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-700/50">
                <th className="text-left py-2 text-sm font-medium text-slate-400">Name</th>
                <th className="text-left py-2 text-sm font-medium text-slate-400">Slug</th>
                <th className="text-left py-2 text-sm font-medium text-slate-400">Status</th>
                <th className="text-right py-2 text-sm font-medium text-slate-400">Submissions</th>
                <th className="text-right py-2 text-sm font-medium text-slate-400">Last Submission</th>
                <th className="text-right py-2 text-sm font-medium text-slate-400">Created</th>
              </tr>
            </thead>
            <tbody>
              {detailedStats.formFlows.map((ff) => (
                <tr key={ff.id} className="border-b border-slate-700/20">
                  <td className="py-3 text-sm text-slate-200">{ff.name}</td>
                  <td className="py-3 text-sm text-slate-400 font-mono">{ff.slug}</td>
                  <td className="py-3">
                    <span className={`px-2 py-0.5 text-xs font-medium rounded capitalize ${getStatusColor(ff.status)}`}>
                      {ff.status}
                    </span>
                  </td>
                  <td className="py-3 text-sm text-slate-300 text-right">{ff.submissionCount}</td>
                  <td className="py-3 text-sm text-slate-500 text-right">
                    {ff.lastSubmissionAt ? new Date(ff.lastSubmissionAt).toLocaleString() : '—'}
                  </td>
                  <td className="py-3 text-sm text-slate-500 text-right">
                    {new Date(ff.createdAt).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-slate-500 text-sm">No forms configured</p>
        )}
      </div>

      {/* Danger Zone */}
      <div className="glass-card border-red-500/30">
        <h2 className="text-lg font-semibold text-red-400 mb-4">Danger Zone</h2>
        <p className="text-slate-400 mb-4">
          Deleting a tenant is permanent and cannot be undone. All data associated with this tenant will be marked as deleted.
        </p>
        <button
          onClick={() => {
            if (confirm('Are you sure you want to delete this tenant? This action cannot be undone.')) {
              deleteMutation.mutate();
            }
          }}
          className="px-4 py-2 rounded-lg text-sm font-medium bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30"
          disabled={deleteMutation.isPending}
        >
          {deleteMutation.isPending ? 'Deleting...' : 'Delete Tenant'}
        </button>
      </div>

      {/* Edit Modal */}
      {showEditModal && (
        <EditTenantModal tenant={tenant} onClose={() => setShowEditModal(false)} />
      )}

      {/* Plan Modal */}
      {showPlanModal && (
        <ChangePlanModal tenant={tenant} onClose={() => setShowPlanModal(false)} />
      )}

      {/* Reset Password Modal */}
      {resetPasswordUser && (
        <ResetPasswordModal
          tenantId={tenantId}
          user={resetPasswordUser}
          onClose={() => setResetPasswordUser(null)}
        />
      )}
    </div>
  );
}

function EditTenantModal({ tenant, onClose }: { tenant: Tenant; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(tenant.name);
  const [error, setError] = useState<string | null>(null);

  const updateMutation = useMutation({
    mutationFn: () => adminApi.tenants.update(tenant.id, { name }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant', tenant.id] });
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
      onClose();
    },
    onError: (err: Error) => {
      setError(err.message);
    },
  });

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="glass-card max-w-md w-full mx-4">
        <h3 className="text-lg font-semibold text-slate-100 mb-4">Edit Tenant</h3>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 mb-4">
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="label">Name</label>
            <input
              type="text"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div>
            <label className="label">Slug</label>
            <input
              type="text"
              className="input font-mono text-slate-500"
              value={tenant.slug}
              disabled
            />
            <p className="text-xs text-slate-600 mt-1">Slug cannot be changed after creation</p>
          </div>

          <div>
            <label className="label">Tenant ID</label>
            <input
              type="text"
              className="input font-mono text-slate-500 text-sm"
              value={tenant.id}
              disabled
            />
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button
              onClick={() => updateMutation.mutate()}
              className="btn-primary"
              disabled={updateMutation.isPending || name === tenant.name}
            >
              {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ChangePlanModal({ tenant, onClose }: { tenant: Tenant; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [plan, setPlan] = useState<'starter' | 'professional' | 'enterprise'>(tenant.plan);
  const [error, setError] = useState<string | null>(null);

  const updatePlanMutation = useMutation({
    mutationFn: () => adminApi.tenants.updatePlan(tenant.id, plan),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant', tenant.id] });
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
      queryClient.invalidateQueries({ queryKey: ['tenants-summary'] });
      onClose();
    },
    onError: (err: Error) => {
      setError(err.message);
    },
  });

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="glass-card max-w-md w-full mx-4">
        <h3 className="text-lg font-semibold text-slate-100 mb-4">Change Plan</h3>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 mb-4">
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="label">Current Plan</label>
            <p className="text-slate-100 capitalize">{tenant.plan}</p>
          </div>

          <div>
            <label className="label">New Plan</label>
            <select
              className="select"
              value={plan}
              onChange={(e) => setPlan(e.target.value as typeof plan)}
            >
              <option value="starter">Starter</option>
              <option value="professional">Professional</option>
              <option value="enterprise">Enterprise</option>
            </select>
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button
              onClick={() => updatePlanMutation.mutate()}
              className="btn-primary"
              disabled={updatePlanMutation.isPending || plan === tenant.plan}
            >
              {updatePlanMutation.isPending ? 'Updating...' : 'Update Plan'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ResetPasswordModal({
  tenantId,
  user,
  onClose,
}: {
  tenantId: string;
  user: { id: string; name: string; email: string };
  onClose: () => void;
}) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const resetMutation = useMutation({
    mutationFn: () => adminApi.tenants.resetUserPassword(tenantId, user.id, newPassword),
    onSuccess: () => {
      setSuccess(true);
      setError(null);
    },
    onError: (err: Error) => {
      setError(err.message);
    },
  });

  const handleSubmit = () => {
    setError(null);
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    resetMutation.mutate();
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="glass-card max-w-md w-full mx-4">
        <h3 className="text-lg font-semibold text-slate-100 mb-4">Reset Password</h3>

        <div className="bg-slate-700/30 rounded-lg p-3 mb-4">
          <p className="text-sm text-slate-300">{user.name}</p>
          <p className="text-xs text-slate-500 font-mono">{user.email}</p>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 mb-4">
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}

        {success ? (
          <div>
            <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-3 mb-4">
              <p className="text-green-400 text-sm">Password has been reset successfully.</p>
            </div>
            <div className="flex justify-end">
              <button onClick={onClose} className="btn-primary">Done</button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="label">New Password</label>
              <input
                type="password"
                className="input"
                placeholder="Minimum 8 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Confirm Password</label>
              <input
                type="password"
                className="input"
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <button type="button" onClick={onClose} className="btn-secondary">
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                className="btn-primary"
                disabled={resetMutation.isPending || !newPassword || !confirmPassword}
              >
                {resetMutation.isPending ? 'Resetting...' : 'Reset Password'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
