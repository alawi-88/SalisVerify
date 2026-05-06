'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '@/lib/api';

interface SecretEntry {
  key: string;
  description?: string;
  category: string;
  isConfigured: boolean;
  lastUpdated?: string;
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [secretValue, setSecretValue] = useState('');
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    key: string;
    success: boolean;
    message: string;
  } | null>(null);

  // Fetch secrets list
  const { data: secretsData, isLoading } = useQuery({
    queryKey: ['platformSecrets'],
    queryFn: () => adminApi.secrets.list(),
    staleTime: 1000 * 60, // 1 minute
  });

  // Set secret mutation
  const setSecretMutation = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) =>
      adminApi.secrets.set(key, value),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['platformSecrets'] });
      setEditingKey(null);
      setSecretValue('');
    },
  });

  // Delete secret mutation
  const deleteSecretMutation = useMutation({
    mutationFn: (key: string) => adminApi.secrets.delete(key),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['platformSecrets'] });
    },
  });

  // Test secret mutation
  const testSecretMutation = useMutation({
    mutationFn: (key: string) => adminApi.secrets.test(key),
    onSuccess: (data, key) => {
      setTestResult({ key, ...data });
      setTestingKey(null);
    },
    onError: (error, key) => {
      setTestResult({
        key,
        success: false,
        message: (error as Error).message,
      });
      setTestingKey(null);
    },
  });

  const handleSaveSecret = (key: string) => {
    if (!secretValue.trim()) return;
    setSecretMutation.mutate({ key, value: secretValue });
  };

  const handleTestSecret = (key: string) => {
    setTestingKey(key);
    setTestResult(null);
    testSecretMutation.mutate(key);
  };

  const getCategoryBadgeColor = (category: string) => {
    switch (category) {
      case 'llm':
        return 'bg-purple-500/20 text-purple-400 border border-purple-500/30';
      case 'api_key':
        return 'bg-blue-500/20 text-blue-400 border border-blue-500/30';
      default:
        return 'bg-slate-500/20 text-slate-400 border border-slate-500/30';
    }
  };

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-100">Platform Settings</h1>
        <p className="text-slate-400 mt-1">
          Configure platform-level API keys and secrets
        </p>
      </div>

      {/* Security Notice */}
      <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 mb-8">
        <div className="flex">
          <div className="flex-shrink-0">
            <svg className="h-5 w-5 text-amber-400" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
            </svg>
          </div>
          <div className="ml-3">
            <h3 className="text-sm font-medium text-amber-400">Security Notice</h3>
            <div className="mt-1 text-sm text-amber-300/80">
              <p>API keys are encrypted at rest and never displayed after being saved. All access is logged for audit purposes.</p>
            </div>
          </div>
        </div>
      </div>

      {/* LLM API Keys Section */}
      <div className="glass-card">
        <div className="px-6 py-4 border-b border-slate-700/50">
          <h2 className="text-lg font-semibold text-slate-100">LLM API Keys</h2>
          <p className="text-sm text-slate-400 mt-1">
            Required for document parsing and AI-powered configuration extraction
          </p>
        </div>

        {isLoading ? (
          <div className="p-6 text-center text-slate-500">Loading secrets...</div>
        ) : (
          <div className="divide-y divide-slate-700/50">
            {secretsData?.secrets
              .filter((s) => s.category === 'llm')
              .map((secret) => (
                <SecretRow
                  key={secret.key}
                  secret={secret}
                  isEditing={editingKey === secret.key}
                  secretValue={secretValue}
                  isSaving={setSecretMutation.isPending && editingKey === secret.key}
                  isTesting={testingKey === secret.key}
                  testResult={testResult?.key === secret.key ? testResult : null}
                  onEdit={() => {
                    setEditingKey(secret.key);
                    setSecretValue('');
                    setTestResult(null);
                  }}
                  onCancel={() => {
                    setEditingKey(null);
                    setSecretValue('');
                  }}
                  onValueChange={setSecretValue}
                  onSave={() => handleSaveSecret(secret.key)}
                  onTest={() => handleTestSecret(secret.key)}
                  onDelete={() => {
                    if (confirm(`Are you sure you want to delete ${secret.key}?`)) {
                      deleteSecretMutation.mutate(secret.key);
                    }
                  }}
                  getCategoryBadgeColor={getCategoryBadgeColor}
                />
              ))}
          </div>
        )}
      </div>

      {/* Help Section */}
      <div className="mt-8 glass-card bg-slate-800/30">
        <h3 className="text-lg font-semibold text-slate-100 mb-4">Getting API Keys</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <h4 className="font-medium text-slate-100 mb-2">Groq API Key</h4>
            <p className="text-sm text-slate-400 mb-2">
              Used for fast, cost-effective document parsing.
            </p>
            <ol className="text-sm text-slate-400 list-decimal list-inside space-y-1">
              <li>Go to <a href="https://console.groq.com" target="_blank" rel="noopener noreferrer" className="text-purple-400 hover:text-purple-300">console.groq.com</a></li>
              <li>Sign up or log in</li>
              <li>Navigate to API Keys</li>
              <li>Create a new API key</li>
            </ol>
          </div>
          <div>
            <h4 className="font-medium text-slate-100 mb-2">Anthropic API Key</h4>
            <p className="text-sm text-slate-400 mb-2">
              Optional fallback for complex document refinement.
            </p>
            <ol className="text-sm text-slate-400 list-decimal list-inside space-y-1">
              <li>Go to <a href="https://console.anthropic.com" target="_blank" rel="noopener noreferrer" className="text-purple-400 hover:text-purple-300">console.anthropic.com</a></li>
              <li>Sign up or log in</li>
              <li>Navigate to API Keys</li>
              <li>Create a new API key</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}

// Secret Row Component
function SecretRow({
  secret,
  isEditing,
  secretValue,
  isSaving,
  isTesting,
  testResult,
  onEdit,
  onCancel,
  onValueChange,
  onSave,
  onTest,
  onDelete,
  getCategoryBadgeColor,
}: {
  secret: SecretEntry;
  isEditing: boolean;
  secretValue: string;
  isSaving: boolean;
  isTesting: boolean;
  testResult: { success: boolean; message: string } | null;
  onEdit: () => void;
  onCancel: () => void;
  onValueChange: (value: string) => void;
  onSave: () => void;
  onTest: () => void;
  onDelete: () => void;
  getCategoryBadgeColor: (category: string) => string;
}) {
  return (
    <div className="px-4 sm:px-6 py-4">
      <div className="flex flex-col sm:flex-row items-start sm:justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <span className="font-mono text-sm font-medium text-slate-100">
              {secret.key}
            </span>
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${getCategoryBadgeColor(secret.category)}`}>
              {secret.category}
            </span>
            {secret.isConfigured ? (
              <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-500/20 text-green-400 border border-green-500/30">
                Configured
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-500/20 text-slate-400 border border-slate-500/30">
                Not configured
              </span>
            )}
          </div>
          <p className="text-sm text-slate-400 mt-1">{secret.description}</p>
          {secret.lastUpdated && (
            <p className="text-xs text-slate-500 mt-1">
              Last updated: {new Date(secret.lastUpdated).toLocaleString()}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {secret.isConfigured && !isEditing && (
            <>
              <button
                onClick={onTest}
                disabled={isTesting}
                className="px-3 py-1.5 text-sm text-blue-400 hover:text-blue-300 hover:bg-blue-500/10 rounded disabled:opacity-50"
              >
                {isTesting ? 'Testing...' : 'Test'}
              </button>
              <button
                onClick={onDelete}
                className="px-3 py-1.5 text-sm text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded"
              >
                Delete
              </button>
            </>
          )}
          {!isEditing && (
            <button
              onClick={onEdit}
              className="btn-secondary"
            >
              {secret.isConfigured ? 'Update' : 'Configure'}
            </button>
          )}
        </div>
      </div>

      {/* Edit Form */}
      {isEditing && (
        <div className="mt-4 p-4 bg-slate-800/50 rounded-lg border border-slate-700/50">
          <label className="block text-sm font-medium text-slate-300 mb-2">
            Enter API Key
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={secretValue}
              onChange={(e) => onValueChange(e.target.value)}
              placeholder={`Enter ${secret.key}...`}
              className="input flex-1 font-mono text-sm"
              autoFocus
            />
            <button
              onClick={onSave}
              disabled={!secretValue.trim() || isSaving}
              className="btn-primary"
            >
              {isSaving ? 'Saving...' : 'Save'}
            </button>
            <button
              onClick={onCancel}
              className="btn-secondary"
            >
              Cancel
            </button>
          </div>
          <p className="text-xs text-slate-500 mt-2">
            The key will be encrypted before storage and cannot be retrieved after saving.
          </p>
        </div>
      )}

      {/* Test Result */}
      {testResult && (
        <div className={`mt-4 p-3 rounded-lg ${testResult.success ? 'bg-green-500/10 border border-green-500/30' : 'bg-red-500/10 border border-red-500/30'}`}>
          <div className="flex items-center gap-2">
            {testResult.success ? (
              <svg className="h-5 w-5 text-green-400" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
            ) : (
              <svg className="h-5 w-5 text-red-400" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
            )}
            <span className={`text-sm font-medium ${testResult.success ? 'text-green-400' : 'text-red-400'}`}>
              {testResult.message}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
