'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminApi } from '@/lib/api';

type TabType = 'admin' | 'secrets';

export default function AuditLogsPage() {
  const [tab, setTab] = useState<TabType>('admin');
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(0);
  const limit = 25;

  // Admin audit logs
  const { data: adminData, isLoading: adminLoading } = useQuery({
    queryKey: ['adminAuditLogs', actionFilter, page],
    queryFn: () =>
      adminApi.audit.list({
        action: actionFilter || undefined,
        limit,
        offset: page * limit,
      }),
    enabled: tab === 'admin',
  });

  // Secrets audit logs
  const { data: secretsData, isLoading: secretsLoading } = useQuery({
    queryKey: ['secretsAuditLogs', page],
    queryFn: () =>
      adminApi.secrets.getAuditLog({
        limit,
        offset: page * limit,
      }),
    enabled: tab === 'secrets',
  });

  const isLoading = tab === 'admin' ? adminLoading : secretsLoading;

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-100">Audit Logs</h1>
        <p className="text-slate-400 mt-1">Track all platform admin actions and secret modifications</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 bg-slate-800/50 rounded-lg p-1 w-fit">
        <button
          onClick={() => { setTab('admin'); setPage(0); }}
          className={`px-4 py-2 text-sm rounded-md transition-colors ${
            tab === 'admin' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Admin Actions
        </button>
        <button
          onClick={() => { setTab('secrets'); setPage(0); }}
          className={`px-4 py-2 text-sm rounded-md transition-colors ${
            tab === 'secrets' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Secrets Audit
        </button>
      </div>

      {/* Filters for admin tab */}
      {tab === 'admin' && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-4 mb-6">
          <select
            value={actionFilter}
            onChange={(e) => { setActionFilter(e.target.value); setPage(0); }}
            className="bg-slate-800 border border-slate-700 rounded-lg px-4 py-2 text-sm text-slate-300 focus:outline-none focus:ring-2 focus:ring-purple-500"
          >
            <option value="">All actions</option>
            <option value="admin.login">Login</option>
            <option value="admin.logout">Logout</option>
            <option value="tenant.create">Tenant Create</option>
            <option value="tenant.activate">Tenant Activate</option>
            <option value="tenant.suspend">Tenant Suspend</option>
            <option value="tenant.delete">Tenant Delete</option>
          </select>
          <span className="text-sm text-slate-500">
            {(adminData?.total || 0)} {(adminData?.total || 0) === 1 ? 'entry' : 'entries'}
          </span>
        </div>
      )}

      {/* Loading */}
      {isLoading && (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-14 bg-slate-800/50 rounded-lg animate-pulse" />
          ))}
        </div>
      )}

      {/* Admin Audit Table */}
      {tab === 'admin' && !adminLoading && (
        <>
          {(adminData?.entries.length || 0) === 0 ? (
            <EmptyState onClear={actionFilter ? () => setActionFilter('') : undefined} />
          ) : (
            <div className="bg-slate-800/50 rounded-lg border border-slate-700/50 overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-700/50">
                    <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase">Timestamp</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase">Action</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase">Resource</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase">Actor</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {adminData?.entries.map((entry) => (
                    <tr key={entry.id} className="border-b border-slate-700/30 hover:bg-slate-800/50">
                      <td className="px-4 py-3 text-sm text-slate-400">
                        {new Date(entry.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3"><ActionBadge action={entry.action} /></td>
                      <td className="px-4 py-3 text-sm text-slate-300">
                        {entry.resourceType && (
                          <span className="text-slate-500">{entry.resourceType}</span>
                        )}
                        {entry.resourceId && (
                          <code className="ml-1 text-xs bg-slate-700/50 px-1.5 py-0.5 rounded text-slate-400">
                            {entry.resourceId.substring(0, 8)}...
                          </code>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-300">
                        {entry.actorEmail || entry.actorId?.substring(0, 8) || '-'}
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-500 font-mono">{entry.ipAddress || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination total={adminData?.total || 0} page={page} limit={limit} setPage={setPage} />
        </>
      )}

      {/* Secrets Audit Table */}
      {tab === 'secrets' && !secretsLoading && (
        <>
          {(secretsData?.entries.length || 0) === 0 ? (
            <EmptyState />
          ) : (
            <div className="bg-slate-800/50 rounded-lg border border-slate-700/50 overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-700/50">
                    <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase">Timestamp</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase">Action</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase">Secret</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase">Actor</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {secretsData?.entries.map((entry, i) => (
                    <tr key={`${entry.createdAt}-${i}`} className="border-b border-slate-700/30 hover:bg-slate-800/50">
                      <td className="px-4 py-3 text-sm text-slate-400">{new Date(entry.createdAt).toLocaleString()}</td>
                      <td className="px-4 py-3"><ActionBadge action={entry.action} /></td>
                      <td className="px-4 py-3">
                        <code className="text-sm text-slate-300 bg-slate-700/50 px-2 py-0.5 rounded">{entry.secretKey}</code>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs px-2 py-0.5 rounded ${
                          entry.actorType === 'admin' ? 'bg-blue-900/50 text-blue-400' : 'bg-green-900/50 text-green-400'
                        }`}>{entry.actorType}</span>
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-500 font-mono">{entry.ipAddress || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination total={secretsData?.total || 0} page={page} limit={limit} setPage={setPage} />
        </>
      )}
    </div>
  );
}

function EmptyState({ onClear }: { onClear?: () => void }) {
  return (
    <div className="text-center py-12 text-slate-500">
      <p>No audit log entries found</p>
      {onClear && (
        <button onClick={onClear} className="mt-2 text-purple-400 hover:text-purple-300 text-sm">
          Clear filter
        </button>
      )}
    </div>
  );
}

function Pagination({ total, page, limit, setPage }: { total: number; page: number; limit: number; setPage: (p: number | ((p: number) => number)) => void }) {
  if (total <= limit) return null;
  return (
    <div className="mt-4 flex flex-col sm:flex-row justify-between items-center gap-2 text-sm text-slate-400">
      <span>Showing {page * limit + 1}-{Math.min((page + 1) * limit, total)} of {total}</span>
      <div className="flex gap-2">
        <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} className="px-3 py-1 bg-slate-800 rounded hover:bg-slate-700 disabled:opacity-50">Previous</button>
        <button onClick={() => setPage((p) => p + 1)} disabled={(page + 1) * limit >= total} className="px-3 py-1 bg-slate-800 rounded hover:bg-slate-700 disabled:opacity-50">Next</button>
      </div>
    </div>
  );
}

function ActionBadge({ action }: { action: string }) {
  const colorMap: Record<string, string> = {
    'admin.login': 'bg-green-900/50 text-green-400',
    'admin.logout': 'bg-slate-700/50 text-slate-400',
    'tenant.create': 'bg-blue-900/50 text-blue-400',
    'tenant.activate': 'bg-green-900/50 text-green-400',
    'tenant.suspend': 'bg-yellow-900/50 text-yellow-400',
    'tenant.delete': 'bg-red-900/50 text-red-400',
    create: 'bg-green-900/50 text-green-400',
    update: 'bg-blue-900/50 text-blue-400',
    delete: 'bg-red-900/50 text-red-400',
    read: 'bg-slate-700/50 text-slate-400',
    test: 'bg-purple-900/50 text-purple-400',
  };
  const color = colorMap[action] || 'bg-slate-700/50 text-slate-400';
  return <code className={`text-sm px-2 py-0.5 rounded ${color}`}>{action}</code>;
}
