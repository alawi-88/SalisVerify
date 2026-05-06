'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiKey, ApiKeyWithSecret } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { useState } from 'react';

export default function ApiKeysPage() {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyEnvironment, setNewKeyEnvironment] = useState<'sandbox' | 'production'>('sandbox');
  const [createdKey, setCreatedKey] = useState<ApiKeyWithSecret | null>(null);
  const [revokeId, setRevokeId] = useState<string | null>(null);

  const { data: apiKeys, isLoading } = useQuery({
    queryKey: ['api-keys'],
    queryFn: () => api.apiKeys.list(),
  });

  const createMutation = useMutation({
    mutationFn: () => api.apiKeys.create(newKeyName, newKeyEnvironment),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['api-keys'] });
      setCreatedKey(data);
      setNewKeyName('');
      setShowCreate(false);
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => api.apiKeys.revoke(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['api-keys'] });
      setRevokeId(null);
    },
  });

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  if (isLoading) {
    return <div className="animate-pulse text-slate-400">Loading API keys...</div>;
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-100">API Keys</h1>
          <p className="text-slate-400 mt-1">
            Manage API keys for integrating with your applications
          </p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary">
          Create API Key
        </button>
      </div>

      {/* Created Key Display */}
      {createdKey && (
        <div className="glass-card mb-6 border-2 border-green-500/30 bg-green-500/10">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="font-semibold text-green-400">API Key Created!</h3>
              <p className="text-sm text-green-300 mt-1">
                Copy this key now. You won&apos;t be able to see it again.
              </p>
            </div>
            <button
              onClick={() => setCreatedKey(null)}
              className="text-green-400 hover:text-green-300 transition-colors"
            >
              &times;
            </button>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <code className="flex-1 bg-slate-800/50 px-4 py-2 rounded border border-green-500/30 text-sm font-mono text-green-300">
              {createdKey.key}
            </code>
            <button
              onClick={() => copyToClipboard(createdKey.key)}
              className="btn-primary"
            >
              Copy
            </button>
          </div>
        </div>
      )}

      {/* API Keys List */}
      {apiKeys?.length === 0 ? (
        <div className="glass-card text-center py-12">
          <p className="text-slate-400 mb-4">No API keys yet</p>
          <button onClick={() => setShowCreate(true)} className="btn-primary">
            Create your first API key
          </button>
        </div>
      ) : (
        <div className="glass-card overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-left text-sm text-slate-400 border-b border-slate-700/50">
                <th className="pb-3 font-medium">Name</th>
                <th className="pb-3 font-medium">Key</th>
                <th className="pb-3 font-medium">Environment</th>
                <th className="pb-3 font-medium">Created</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3"></th>
              </tr>
            </thead>
            <tbody>
              {apiKeys?.map((key) => (
                <tr key={key.id} className="border-b border-slate-700/30 last:border-0">
                  <td className="py-4 font-medium text-slate-200">{key.name}</td>
                  <td className="py-4">
                    <code className="text-sm text-slate-400 bg-slate-800/50 px-2 py-1 rounded">
                      {key.keyPrefix}...
                    </code>
                  </td>
                  <td className="py-4">
                    <span
                      className={`px-2 py-0.5 text-xs font-medium rounded ${
                        key.environment === 'production'
                          ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                          : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                      }`}
                    >
                      {key.environment}
                    </span>
                  </td>
                  <td className="py-4 text-sm text-slate-400">
                    {formatDate(key.createdAt)}
                  </td>
                  <td className="py-4">
                    {key.revokedAt ? (
                      <span className="px-2 py-0.5 text-xs font-medium bg-slate-700/50 text-slate-500 rounded border border-slate-600/30">
                        Revoked
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-xs font-medium bg-green-500/20 text-green-400 rounded border border-green-500/30">
                        Active
                      </span>
                    )}
                  </td>
                  <td className="py-4 text-right">
                    {!key.revokedAt && (
                      <button
                        onClick={() => setRevokeId(key.id)}
                        className="text-red-400 hover:text-red-300 text-sm transition-colors"
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Usage Instructions */}
      <div className="glass-card mt-6">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">How to Use</h2>
        <div className="space-y-4 text-sm">
          <div>
            <h3 className="font-medium text-slate-200">API Endpoint</h3>
            <code className="block bg-slate-800/50 px-4 py-2 rounded mt-2 text-purple-400 border border-slate-700/50">
              POST https://api.salisverify.com/api/v1/verify
            </code>
          </div>
          <div>
            <h3 className="font-medium text-slate-200">Request Example</h3>
            <pre className="block bg-slate-800/50 px-4 py-2 rounded mt-2 text-slate-300 overflow-x-auto border border-slate-700/50">
{`curl -X POST https://api.salisverify.com/api/v1/verify \\
  -H "Authorization: Bearer sk_test_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "subject": {
      "type": "individual",
      "firstName": "John",
      "lastName": "Doe",
      "ssn": "123-45-6789",
      "dateOfBirth": "1985-03-15"
    }
  }'`}
            </pre>
          </div>
        </div>
      </div>

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="glass-card max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-slate-100 mb-4">
              Create API Key
            </h3>

            <div className="space-y-4">
              <div>
                <label className="label">Key Name</label>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g., Mobile App, Website Integration"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                />
              </div>

              <div>
                <label className="label">Environment</label>
                <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
                  <label className={`flex-1 cursor-pointer p-3 rounded-lg border-2 transition-colors ${
                    newKeyEnvironment === 'sandbox' ? 'border-purple-500 bg-purple-500/10' : 'border-slate-700 hover:border-slate-600'
                  }`}>
                    <input
                      type="radio"
                      name="environment"
                      value="sandbox"
                      checked={newKeyEnvironment === 'sandbox'}
                      onChange={() => setNewKeyEnvironment('sandbox')}
                      className="sr-only"
                    />
                    <div className="flex items-center gap-2">
                      <span className="text-lg">🧪</span>
                      <span className="text-sm text-slate-300">Sandbox (testing)</span>
                    </div>
                  </label>
                  <label className={`flex-1 cursor-pointer p-3 rounded-lg border-2 transition-colors ${
                    newKeyEnvironment === 'production' ? 'border-purple-500 bg-purple-500/10' : 'border-slate-700 hover:border-slate-600'
                  }`}>
                    <input
                      type="radio"
                      name="environment"
                      value="production"
                      checked={newKeyEnvironment === 'production'}
                      onChange={() => setNewKeyEnvironment('production')}
                      className="sr-only"
                    />
                    <div className="flex items-center gap-2">
                      <span className="text-lg">🚀</span>
                      <span className="text-sm text-slate-300">Production</span>
                    </div>
                  </label>
                </div>
              </div>

              {newKeyEnvironment === 'production' && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded text-sm text-amber-400">
                  Production keys will incur real charges and call real provider APIs.
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setShowCreate(false)} className="btn-secondary">
                Cancel
              </button>
              <button
                onClick={() => createMutation.mutate()}
                className="btn-primary"
                disabled={createMutation.isPending || !newKeyName}
              >
                {createMutation.isPending ? 'Creating...' : 'Create Key'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revoke Modal */}
      {revokeId && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="glass-card max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-slate-100 mb-2">Revoke API Key</h3>
            <p className="text-slate-400 mb-6">
              Are you sure you want to revoke this API key? Any applications using this
              key will immediately lose access.
            </p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setRevokeId(null)} className="btn-secondary">
                Cancel
              </button>
              <button
                onClick={() => revokeMutation.mutate(revokeId)}
                className="btn-danger"
                disabled={revokeMutation.isPending}
              >
                {revokeMutation.isPending ? 'Revoking...' : 'Revoke Key'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
