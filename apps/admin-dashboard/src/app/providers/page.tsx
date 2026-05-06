'use client';

import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { adminApi, Provider } from '@/lib/api';
import Link from 'next/link';

export default function ProvidersPage() {
  const queryClient = useQueryClient();
  const [actionMenu, setActionMenu] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<Provider | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu when clicking outside
  useEffect(() => {
    if (!actionMenu) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setActionMenu(null);
      }
    };

    // Add listener with a small delay to avoid immediate closing
    const timeoutId = setTimeout(() => {
      document.addEventListener('click', handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener('click', handleClickOutside);
    };
  }, [actionMenu]);

  const { data: providers, isLoading } = useQuery({
    queryKey: ['providers'],
    queryFn: () => adminApi.providers.list(),
  });

  const { data: stats } = useQuery({
    queryKey: ['adapter-stats'],
    queryFn: () => adminApi.providers.getStats(),
  });

  const refreshMutation = useMutation({
    mutationFn: () => adminApi.providers.refresh(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['adapter-stats'] });
      queryClient.invalidateQueries({ queryKey: ['providers'] });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ code, isActive }: { code: string; isActive: boolean }) =>
      adminApi.providers.update(code, { isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['providers'] });
      setActionMenu(null);
    },
  });

  const [deleteError, setDeleteError] = useState<string | null>(null);

  const deleteMutation = useMutation({
    mutationFn: (code: string) => adminApi.providers.delete(code),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['providers'] });
      queryClient.invalidateQueries({ queryKey: ['adapter-stats'] });
      setDeleteConfirm(null);
      setDeleteError(null);
    },
    onError: (error: Error) => {
      setDeleteError(error.message || 'Failed to delete provider');
    },
  });

  const getCategoryColor = (category: string) => {
    const colors: Record<string, string> = {
      credit_bureau: 'bg-blue-500/20 text-blue-400 border border-blue-500/30',
      credit: 'bg-blue-500/20 text-blue-400 border border-blue-500/30',
      identity: 'bg-purple-500/20 text-purple-400 border border-purple-500/30',
      aml: 'bg-amber-500/20 text-amber-400 border border-amber-500/30',
      fraud: 'bg-red-500/20 text-red-400 border border-red-500/30',
      custom: 'bg-slate-500/20 text-slate-400 border border-slate-500/30',
    };
    return colors[category] || colors.custom;
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Provider Management</h1>
          <p className="text-slate-400 mt-1">Configure and manage provider API integrations</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
          <button
            onClick={() => refreshMutation.mutate()}
            className="btn-secondary"
            disabled={refreshMutation.isPending}
          >
            {refreshMutation.isPending ? 'Refreshing...' : 'Refresh Adapters'}
          </button>
          <Link href="/providers/new" className="btn-primary">
            + Add Provider
          </Link>
        </div>
      </div>

      {/* Stats Bar */}
      <div className="glass-card p-4 mb-6 flex flex-wrap items-center gap-2 sm:gap-4 md:gap-8">
        <div>
          <span className="text-sm text-slate-400">Total Providers:</span>
          <span className="ml-2 font-semibold text-slate-100">{stats?.totalProviders || 0}</span>
        </div>
        <div>
          <span className="text-sm text-slate-400">Active:</span>
          <span className="ml-2 font-semibold text-green-400">{stats?.activeProviders || 0}</span>
        </div>
        <div>
          <span className="text-sm text-slate-400">API Configured:</span>
          <span className="ml-2 font-semibold text-purple-400">{stats?.withApiConfig || 0}</span>
        </div>
        <div className="sm:ml-auto text-sm text-slate-500">
          Last refresh: {stats?.lastRefresh ? new Date(stats.lastRefresh).toLocaleString() : 'Never'}
        </div>
      </div>

      {/* Providers List */}
      <div className="glass-card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-700/50">
              <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Provider</th>
              <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Category</th>
              <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Check Types</th>
              <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">API Config</th>
              <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">Status</th>
              <th className="text-right py-3 px-4 text-sm font-medium text-slate-400">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-500">
                  Loading providers...
                </td>
              </tr>
            ) : providers?.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-500">
                  No providers configured. Add your first provider to get started.
                </td>
              </tr>
            ) : (
              providers?.map((provider) => (
                <tr key={provider.code} className="border-b border-slate-700/30 hover:bg-slate-800/30 transition-colors">
                  <td className="py-4 px-4">
                    <div className="font-medium text-slate-100">{provider.name}</div>
                    <div className="text-xs text-slate-500 font-mono">{provider.code}</div>
                  </td>
                  <td className="py-4 px-4">
                    <span className={`px-2 py-1 text-xs font-medium rounded ${getCategoryColor(provider.category)}`}>
                      {provider.category.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-4 px-4">
                    <span className="text-sm text-slate-400">
                      {provider.checkTypes?.length || 0} types
                    </span>
                  </td>
                  <td className="py-4 px-4">
                    {provider.apiConfig ? (
                      <span className="px-2 py-1 text-xs font-medium bg-green-500/20 text-green-400 border border-green-500/30 rounded">
                        Configured
                      </span>
                    ) : (
                      <span className="px-2 py-1 text-xs font-medium bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded">
                        Not Set
                      </span>
                    )}
                  </td>
                  <td className="py-4 px-4">
                    <span className={`px-2 py-1 text-xs font-medium rounded ${
                      provider.isActive
                        ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                        : 'bg-slate-500/20 text-slate-400 border border-slate-500/30'
                    }`}>
                      {provider.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="py-4 px-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Link
                        href={`/providers/${provider.code}`}
                        className="text-purple-400 hover:text-purple-300 text-sm font-medium"
                      >
                        Configure
                      </Link>
                      <div className="relative" ref={actionMenu === provider.code ? menuRef : undefined}>
                        <button
                          onClick={() => setActionMenu(actionMenu === provider.code ? null : provider.code)}
                          className="p-1 text-slate-400 hover:text-slate-300 rounded"
                        >
                          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                            <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
                          </svg>
                        </button>
                        {actionMenu === provider.code && (
                          <div className="absolute right-0 mt-1 w-48 bg-slate-800 rounded-lg shadow-lg border border-slate-700/50 py-1 z-50">
                            <button
                              onClick={() => {
                                toggleActiveMutation.mutate({
                                  code: provider.code,
                                  isActive: !provider.isActive,
                                });
                              }}
                              className="w-full px-4 py-2 text-left text-sm text-slate-300 hover:bg-slate-700/50 flex items-center gap-2"
                            >
                              {provider.isActive ? (
                                <>
                                  <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                                  </svg>
                                  Deactivate
                                </>
                              ) : (
                                <>
                                  <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                  </svg>
                                  Activate
                                </>
                              )}
                            </button>
                            <button
                              onClick={() => {
                                setActionMenu(null);
                                setDeleteConfirm(provider);
                              }}
                              className="w-full px-4 py-2 text-left text-sm text-red-400 hover:bg-red-500/10 flex items-center gap-2"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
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
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="glass-card max-w-md w-full mx-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-red-500/20 rounded-full flex items-center justify-center">
                <svg className="w-6 h-6 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-100">Delete Provider</h3>
                <p className="text-sm text-slate-400">This action cannot be undone</p>
              </div>
            </div>
            <p className="text-slate-300 mb-6">
              Are you sure you want to delete <span className="font-semibold text-slate-100">{deleteConfirm.name}</span>?
              This will remove all associated check types and configurations.
            </p>
            {deleteError && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 mb-4">
                <p className="text-sm text-red-400">{deleteError}</p>
              </div>
            )}
            <div className="flex justify-end gap-3">
              <button
                onClick={() => {
                  setDeleteConfirm(null);
                  setDeleteError(null);
                }}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                onClick={() => deleteMutation.mutate(deleteConfirm.code)}
                disabled={deleteMutation.isPending}
                className="btn-danger"
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete Provider'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
