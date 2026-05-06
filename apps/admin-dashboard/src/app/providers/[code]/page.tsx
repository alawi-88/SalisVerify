'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { adminApi, Provider, ProviderApiConfig, EndpointConfig, FieldMapping, ParsedDocument, ExtractedProviderConfig, RuleField, RuleFieldType, InputField } from '@/lib/api';
import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { DocumentUploader } from '@/components/DocumentUploader';
import { ExtractionPreview } from '@/components/ExtractionPreview';

export default function ProviderConfigPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const providerCode = params.code as string;

  const [activeTab, setActiveTab] = useState<'general' | 'api' | 'check-types'>('general');
  const [editingCheckType, setEditingCheckType] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const { data: provider, isLoading, error } = useQuery({
    queryKey: ['provider', providerCode],
    queryFn: () => adminApi.providers.getConfig(providerCode),
  });

  const updateMutation = useMutation({
    mutationFn: (updates: Partial<Provider>) => adminApi.providers.update(providerCode, updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['provider', providerCode] });
      queryClient.invalidateQueries({ queryKey: ['providers'] });
    },
  });

  const updateApiConfigMutation = useMutation({
    mutationFn: (apiConfig: ProviderApiConfig) => adminApi.providers.updateApiConfig(providerCode, apiConfig),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['provider', providerCode] });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (isActive: boolean) => adminApi.providers.update(providerCode, { isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['provider', providerCode] });
      queryClient.invalidateQueries({ queryKey: ['providers'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => adminApi.providers.delete(providerCode),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['providers'] });
      router.push('/providers');
    },
  });

  if (isLoading) {
    return (
      <div className="animate-pulse">
        <div className="h-8 bg-slate-700 rounded w-48 mb-4"></div>
        <div className="glass-card h-64 bg-slate-800/50"></div>
      </div>
    );
  }

  if (error || !provider) {
    return (
      <div className="glass-card bg-red-500/10 border border-red-500/30">
        <h3 className="font-semibold text-red-400">Error loading provider</h3>
        <p className="text-sm text-red-300 mt-1">{(error as Error)?.message || 'Provider not found'}</p>
        <Link href="/providers" className="btn-secondary mt-4 inline-block">
          Back to Providers
        </Link>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <Link href="/providers" className="text-slate-400 hover:text-slate-200 transition-colors">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-white">{provider.name}</h1>
            <p className="text-slate-400 font-mono text-sm">{provider.code}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className={`px-3 py-1 text-sm font-medium rounded-full border ${
            provider.isActive
              ? 'bg-green-500/20 text-green-400 border-green-500/30'
              : 'bg-slate-500/20 text-slate-400 border-slate-500/30'
          }`}>
            {provider.isActive ? 'Active' : 'Inactive'}
          </span>
          <button
            onClick={() => toggleActiveMutation.mutate(!provider.isActive)}
            disabled={toggleActiveMutation.isPending}
            className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${
              provider.isActive
                ? 'border-slate-600 text-slate-300 hover:bg-slate-700/50'
                : 'border-green-500/50 text-green-400 hover:bg-green-500/10'
            } disabled:opacity-50`}
          >
            {toggleActiveMutation.isPending
              ? 'Updating...'
              : provider.isActive
              ? 'Deactivate'
              : 'Activate'}
          </button>
          <button
            onClick={() => setShowDeleteConfirm(true)}
            className="px-4 py-2 text-sm font-medium text-red-400 border border-red-500/50 rounded-lg hover:bg-red-500/10 transition-colors"
          >
            Delete
          </button>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-6 max-w-md w-full mx-4 shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-red-500/20 rounded-full flex items-center justify-center">
                <svg className="w-6 h-6 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white">Delete Provider</h3>
                <p className="text-sm text-slate-400">This action cannot be undone</p>
              </div>
            </div>
            <p className="text-slate-300 mb-6">
              Are you sure you want to delete <span className="font-semibold text-white">{provider.name}</span>?
              This will remove all associated check types and configurations.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 text-sm text-slate-300 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => deleteMutation.mutate()}
                disabled={deleteMutation.isPending}
                className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-500 disabled:opacity-50 transition-colors"
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete Provider'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-slate-700/50 mb-6">
        <nav className="flex gap-8">
          {(['general', 'api', 'check-types'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors ${
                activeTab === tab
                  ? 'border-purple-500 text-purple-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab === 'general' && 'General Settings'}
              {tab === 'api' && 'API Configuration'}
              {tab === 'check-types' && 'Check Types'}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'general' && (
        <GeneralSettingsTab
          provider={provider}
          onUpdate={(updates) => updateMutation.mutate(updates)}
          isPending={updateMutation.isPending}
        />
      )}

      {activeTab === 'api' && (
        <ApiConfigTab
          provider={provider}
          onUpdate={(apiConfig) => updateApiConfigMutation.mutate(apiConfig)}
          isPending={updateApiConfigMutation.isPending}
        />
      )}

      {activeTab === 'check-types' && (
        <CheckTypesTab
          provider={provider}
          editingCheckType={editingCheckType}
          setEditingCheckType={setEditingCheckType}
        />
      )}
    </div>
  );
}

// General Settings Tab
function GeneralSettingsTab({
  provider,
  onUpdate,
  isPending,
}: {
  provider: Provider;
  onUpdate: (updates: Partial<Provider>) => void;
  isPending: boolean;
}) {
  const [formData, setFormData] = useState({
    name: provider.name,
    description: provider.description || '',
    category: provider.category,
    documentationUrl: provider.documentationUrl || '',
    isActive: provider.isActive,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdate(formData);
  };

  return (
    <form onSubmit={handleSubmit} className="glass-card max-w-2xl">
      <h3 className="text-lg font-semibold text-white mb-4">General Information</h3>

      <div className="space-y-4">
        <div>
          <label className="label">Display Name</label>
          <input
            type="text"
            className="input"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          />
        </div>

        <div>
          <label className="label">Category</label>
          <select
            className="input"
            value={formData.category}
            onChange={(e) => setFormData({ ...formData, category: e.target.value })}
          >
            <option value="credit">Credit Bureau</option>
            <option value="identity">Identity Verification</option>
            <option value="government">Government</option>
            <option value="aml">AML/Sanctions</option>
            <option value="fraud">Fraud Detection</option>
            <option value="custom">Custom</option>
          </select>
        </div>

        <div>
          <label className="label">Description</label>
          <textarea
            className="input"
            rows={3}
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          />
        </div>

        <div>
          <label className="label">Documentation URL</label>
          <input
            type="url"
            className="input"
            value={formData.documentationUrl}
            onChange={(e) => setFormData({ ...formData, documentationUrl: e.target.value })}
            placeholder="https://docs.provider.com/api"
          />
        </div>

        <div className="flex items-center gap-3">
          <input
            type="checkbox"
            id="isActive"
            checked={formData.isActive}
            onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
            className="h-4 w-4 text-purple-600 bg-slate-700 border-slate-600 rounded focus:ring-purple-500 focus:ring-offset-slate-800"
          />
          <label htmlFor="isActive" className="text-sm text-slate-300">
            Provider is active and available for tenant configuration
          </label>
        </div>
      </div>

      <div className="mt-6 flex justify-end">
        <button type="submit" className="btn-primary" disabled={isPending}>
          {isPending ? 'Saving...' : 'Save Changes'}
        </button>
      </div>
    </form>
  );
}

// API Configuration Tab
function ApiConfigTab({
  provider,
  onUpdate,
  isPending,
}: {
  provider: Provider;
  onUpdate: (apiConfig: ProviderApiConfig) => void;
  isPending: boolean;
}) {
  const queryClient = useQueryClient();
  const [config, setConfig] = useState<ProviderApiConfig>(provider.apiConfig || {
    baseUrl: '',
    auth: {
      type: 'api_key',
      location: 'header',
      keyName: 'Authorization',
      valueTemplate: 'Bearer {{api_key}}',
    },
    timeout: 30000,
    retry: {
      maxAttempts: 3,
      delayMs: 1000,
      backoffMultiplier: 2,
    },
  });

  const [showDocUpload, setShowDocUpload] = useState(false);
  const [parsedDoc, setParsedDoc] = useState<ParsedDocument | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isCreatingCheckTypes, setIsCreatingCheckTypes] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdate(config);
  };

  const handleParseComplete = (result: ParsedDocument) => {
    setParsedDoc(result);
    setUploadError(null);
  };

  const handleApplyExtraction = async (extractedConfig: ExtractedProviderConfig) => {
    // Apply extracted config to the form
    setConfig((prev) => ({
      ...prev,
      baseUrl: extractedConfig.baseUrl || prev.baseUrl,
      auth: {
        ...prev.auth!,
        type: extractedConfig.authType || prev.auth?.type || 'api_key',
        location: extractedConfig.authLocation || prev.auth?.location || 'header',
        keyName: extractedConfig.authKeyName || prev.auth?.keyName || 'Authorization',
        valueTemplate: extractedConfig.authType === 'bearer'
          ? 'Bearer {{api_key}}'
          : extractedConfig.authType === 'basic'
          ? 'Basic {{credentials}}'
          : prev.auth?.valueTemplate || '{{api_key}}',
      },
    }));

    // Create check types from selected endpoints
    if (extractedConfig.endpoints && extractedConfig.endpoints.length > 0) {
      setIsCreatingCheckTypes(true);
      try {
        for (const endpoint of extractedConfig.endpoints) {
          // Generate a code from the endpoint name
          const code = endpoint.suggestedCheckType ||
            endpoint.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

          // Map response fields to rule fields
          const ruleFields: RuleField[] = (endpoint.responseFields || []).map(field => ({
            path: field.path,
            label: field.path.split('.').pop()?.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) || field.path,
            type: (field.type === 'object' ? 'string' : field.type) as RuleFieldType,
            description: field.description,
          }));

          // Create the check type
          await adminApi.providers.checkTypes.create(provider.code, {
            code,
            name: endpoint.name,
            description: endpoint.description,
            ruleFields,
            endpointConfig: {
              method: endpoint.method as 'GET' | 'POST' | 'PUT' | 'PATCH',
              path: endpoint.path,
              fieldMappings: [],
              bodyTemplate: endpoint.requestBody,
            },
          });
        }
        // Refresh the provider data to show new check types
        queryClient.invalidateQueries({ queryKey: ['provider', provider.code] });
      } catch (error) {
        setUploadError(`Failed to create check types: ${(error as Error).message}`);
      } finally {
        setIsCreatingCheckTypes(false);
      }
    }

    // Close the import panel
    setParsedDoc(null);
    setShowDocUpload(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Import from Documentation */}
      <div className="glass-card bg-gradient-to-r from-purple-900/30 to-indigo-900/30 border-purple-500/30">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-purple-300">Import from Documentation</h3>
            <p className="text-sm text-purple-400 mt-1">
              Upload API documentation to auto-fill configuration settings
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowDocUpload(!showDocUpload)}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
              showDocUpload
                ? 'bg-purple-500/30 text-purple-300 border border-purple-500/50'
                : 'bg-purple-600 text-white hover:bg-purple-500'
            }`}
          >
            {showDocUpload ? 'Hide Import' : 'Import Documentation'}
          </button>
        </div>

        {showDocUpload && (
          <div className="mt-4 pt-4 border-t border-purple-500/30">
            {uploadError && (
              <div className="mb-4 p-3 bg-red-500/20 border border-red-500/30 rounded-lg text-sm text-red-300">
                {uploadError}
              </div>
            )}

            {parsedDoc ? (
              <ExtractionPreview
                result={parsedDoc}
                onApply={handleApplyExtraction}
                onCancel={() => {
                  setParsedDoc(null);
                  setUploadError(null);
                }}
                isApplying={isCreatingCheckTypes}
              />
            ) : (
              <DocumentUploader
                onParseComplete={handleParseComplete}
                onError={(error) => setUploadError(error)}
              />
            )}
          </div>
        )}
      </div>

      {/* Base Configuration */}
      <div className="glass-card">
        <h3 className="text-lg font-semibold text-white mb-4">Base Configuration</h3>

        <div className="space-y-4">
          <div>
            <label className="label">Base URL</label>
            <input
              type="url"
              className="input"
              value={config.baseUrl || ''}
              onChange={(e) => setConfig({ ...config, baseUrl: e.target.value })}
              placeholder="https://api.provider.com/v1"
            />
            <p className="text-xs text-slate-400 mt-1">The base URL for all API requests</p>
          </div>

          <div>
            <label className="label">Timeout (ms)</label>
            <input
              type="number"
              className="input"
              value={config.timeout || 30000}
              onChange={(e) => setConfig({ ...config, timeout: parseInt(e.target.value) })}
            />
          </div>
        </div>
      </div>

      {/* Authentication */}
      <div className="glass-card">
        <h3 className="text-lg font-semibold text-white mb-4">Authentication</h3>
        <p className="text-sm text-slate-400 mb-4">
          Configure how the platform authenticates with this provider's API. The actual API key/credentials are stored separately per tenant.
        </p>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Auth Type</label>
              <select
                className="input"
                value={config.auth?.type || 'api_key'}
                onChange={(e) => {
                  const authType = e.target.value as any;
                  // Auto-suggest values based on auth type
                  const suggestions: Record<string, { keyName: string; valueTemplate: string }> = {
                    api_key: { keyName: 'X-API-Key', valueTemplate: '{{api_key}}' },
                    bearer: { keyName: 'Authorization', valueTemplate: 'Bearer {{api_key}}' },
                    basic: { keyName: 'Authorization', valueTemplate: 'Basic {{credentials}}' },
                    oauth2: { keyName: 'Authorization', valueTemplate: 'Bearer {{access_token}}' },
                    custom: { keyName: '', valueTemplate: '' },
                  };
                  const suggestion = suggestions[authType] || suggestions.api_key;
                  setConfig({
                    ...config,
                    auth: {
                      ...config.auth!,
                      type: authType,
                      keyName: config.auth?.keyName || suggestion.keyName,
                      valueTemplate: config.auth?.valueTemplate || suggestion.valueTemplate,
                    }
                  });
                }}
              >
                <option value="api_key">API Key</option>
                <option value="bearer">Bearer Token</option>
                <option value="basic">Basic Auth</option>
                <option value="oauth2">OAuth 2.0</option>
                <option value="custom">Custom</option>
              </select>
              <p className="text-xs text-slate-400 mt-1">How the provider expects authentication</p>
            </div>

            <div>
              <label className="label">Location</label>
              <select
                className="input"
                value={config.auth?.location || 'header'}
                onChange={(e) => setConfig({
                  ...config,
                  auth: { ...config.auth!, location: e.target.value as any }
                })}
              >
                <option value="header">Header</option>
                <option value="query">Query Parameter</option>
                <option value="body">Request Body</option>
              </select>
              <p className="text-xs text-slate-400 mt-1">Where to send the credentials</p>
            </div>
          </div>

          <div>
            <label className="label">Key Name</label>
            <input
              type="text"
              className="input"
              value={config.auth?.keyName || ''}
              onChange={(e) => setConfig({
                ...config,
                auth: { ...config.auth!, keyName: e.target.value }
              })}
              placeholder="Authorization"
            />
            <p className="text-xs text-slate-400 mt-1">
              The header or parameter name (e.g., "Authorization", "X-API-Key", "api_key")
            </p>
          </div>

          <div>
            <label className="label">Value Template</label>
            <input
              type="text"
              className="input font-mono text-sm"
              value={config.auth?.valueTemplate || ''}
              onChange={(e) => setConfig({
                ...config,
                auth: { ...config.auth!, valueTemplate: e.target.value }
              })}
              placeholder="Bearer {{api_key}}"
            />
            <p className="text-xs text-slate-400 mt-1">
              Template for the value. Use placeholders: <code className="bg-slate-700 px-1 rounded text-purple-300">{'{{api_key}}'}</code> for API keys,
              <code className="bg-slate-700 px-1 rounded text-purple-300 ml-1">{'{{credentials}}'}</code> for Base64 encoded user:pass
            </p>
          </div>

          {/* Info box about credentials */}
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4 mt-4">
            <div className="flex items-start gap-2">
              <svg className="w-5 h-5 text-blue-400 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
              </svg>
              <div>
                <h4 className="text-sm font-medium text-blue-300">About API Credentials</h4>
                <p className="text-sm text-blue-400 mt-1">
                  The actual API keys are not stored here. Each tenant configures their own credentials in the
                  <span className="font-medium text-blue-300"> Tenant Provider Settings</span>. This configuration only defines
                  <span className="italic"> how</span> credentials should be sent to the provider.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Retry Configuration */}
      <div className="glass-card">
        <h3 className="text-lg font-semibold text-white mb-4">Retry Configuration</h3>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="label">Max Attempts</label>
            <input
              type="number"
              className="input"
              value={config.retry?.maxAttempts || 3}
              onChange={(e) => setConfig({
                ...config,
                retry: { ...config.retry!, maxAttempts: parseInt(e.target.value) }
              })}
              min={1}
              max={10}
            />
          </div>

          <div>
            <label className="label">Delay (ms)</label>
            <input
              type="number"
              className="input"
              value={config.retry?.delayMs || 1000}
              onChange={(e) => setConfig({
                ...config,
                retry: { ...config.retry!, delayMs: parseInt(e.target.value) }
              })}
            />
          </div>

          <div>
            <label className="label">Backoff Multiplier</label>
            <input
              type="number"
              className="input"
              value={config.retry?.backoffMultiplier || 2}
              onChange={(e) => setConfig({
                ...config,
                retry: { ...config.retry!, backoffMultiplier: parseFloat(e.target.value) }
              })}
              step={0.5}
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button type="submit" className="btn-primary" disabled={isPending}>
          {isPending ? 'Saving...' : 'Save API Configuration'}
        </button>
      </div>
    </form>
  );
}

// Check Types Tab
function CheckTypesTab({
  provider,
  editingCheckType,
  setEditingCheckType,
}: {
  provider: Provider;
  editingCheckType: string | null;
  setEditingCheckType: (code: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const [showAddModal, setShowAddModal] = useState(false);
  const [fetchingSampleFor, setFetchingSampleFor] = useState<string | null>(null);

  const deleteCheckTypeMutation = useMutation({
    mutationFn: (checkTypeCode: string) =>
      adminApi.providers.checkTypes.delete(provider.code, checkTypeCode),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['provider', provider.code] });
    },
  });

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold text-white">Check Types</h3>
        <button onClick={() => setShowAddModal(true)} className="btn-primary">
          + Add Check Type
        </button>
      </div>

      <div className="space-y-4">
        {provider.checkTypes?.length === 0 ? (
          <div className="glass-card text-center py-8 text-slate-400">
            No check types configured. Add your first check type to define API endpoints.
          </div>
        ) : (
          provider.checkTypes?.map((checkType) => (
            <div key={checkType.code} className="glass-card">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-semibold text-white">{checkType.name}</h4>
                    <span className="text-xs font-mono text-slate-400 bg-slate-700/50 px-2 py-0.5 rounded">
                      {checkType.code}
                    </span>
                    {/* Sample Response Status */}
                    {checkType.sampleResponse && Object.keys(checkType.sampleResponse).length > 0 ? (
                      <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
                        ✓ Sample
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30">
                        No Sample
                      </span>
                    )}
                    <span className={`px-2 py-0.5 text-xs font-medium rounded-full border ${
                      checkType.isActive
                        ? 'bg-green-500/20 text-green-400 border-green-500/30'
                        : 'bg-slate-500/20 text-slate-400 border-slate-500/30'
                    }`}>
                      {checkType.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  {checkType.description && (
                    <p className="text-sm text-slate-400 mt-1">{checkType.description}</p>
                  )}
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => setFetchingSampleFor(checkType.code)}
                    className="text-blue-400 hover:text-blue-300 text-sm font-medium transition-colors flex items-center gap-1"
                  >
                    {checkType.sampleResponse && Object.keys(checkType.sampleResponse).length > 0
                      ? '🔄 Update Sample'
                      : '📥 Fetch Sample'}
                  </button>
                  <button
                    onClick={() => setEditingCheckType(checkType.code)}
                    className="text-purple-400 hover:text-purple-300 text-sm font-medium transition-colors"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => {
                      if (confirm(`Delete check type "${checkType.name}"?`)) {
                        deleteCheckTypeMutation.mutate(checkType.code);
                      }
                    }}
                    className="text-red-400 hover:text-red-300 text-sm font-medium transition-colors"
                  >
                    Delete
                  </button>
                </div>
              </div>

              {/* Endpoint Info */}
              {checkType.endpointConfig && (
                <div className="mt-4 pt-4 border-t border-slate-700/50">
                  <div className="flex items-center gap-4 text-sm">
                    <span className="px-2 py-1 bg-purple-500/20 text-purple-400 font-mono rounded border border-purple-500/30">
                      {checkType.endpointConfig.method}
                    </span>
                    <span className="font-mono text-slate-300">{checkType.endpointConfig.path}</span>
                  </div>
                </div>
              )}

              {/* Rule Fields Preview */}
              {checkType.ruleFields?.length > 0 && (
                <div className="mt-4 pt-4 border-t border-slate-700/50">
                  <p className="text-xs font-medium text-slate-500 mb-2">Available Rule Fields</p>
                  <div className="flex flex-wrap gap-2">
                    {checkType.ruleFields.slice(0, 8).map((field) => (
                      <span
                        key={field.path}
                        className="px-2 py-1 text-xs bg-slate-700/50 text-slate-300 rounded border border-slate-600/50"
                      >
                        {field.label} ({field.type})
                      </span>
                    ))}
                    {checkType.ruleFields.length > 8 && (
                      <span className="px-2 py-1 text-xs bg-slate-700/50 text-slate-400 rounded border border-slate-600/50">
                        +{checkType.ruleFields.length - 8} more
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Add Check Type Modal */}
      {showAddModal && (
        <AddCheckTypeModal
          providerCode={provider.code}
          onClose={() => setShowAddModal(false)}
        />
      )}

      {/* Edit Check Type Modal */}
      {editingCheckType && (
        <EditCheckTypeModal
          providerCode={provider.code}
          checkType={provider.checkTypes?.find(ct => ct.code === editingCheckType)!}
          onClose={() => setEditingCheckType(null)}
        />
      )}

      {/* Fetch Sample Response Modal */}
      {fetchingSampleFor && (
        <FetchSampleResponseModal
          providerCode={provider.code}
          checkType={provider.checkTypes?.find(ct => ct.code === fetchingSampleFor)!}
          credentialSchema={provider.credentialSchema}
          apiConfig={provider.apiConfig}
          onClose={() => setFetchingSampleFor(null)}
          onSaved={() => setFetchingSampleFor(null)}
        />
      )}
    </div>
  );
}

// Add Check Type Modal
function AddCheckTypeModal({
  providerCode,
  onClose,
}: {
  providerCode: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    description: '',
    endpointConfig: {
      method: 'GET' as const,
      path: '',
      fieldMappings: [] as FieldMapping[],
    },
    ruleFields: [] as RuleField[],
  });

  const [newField, setNewField] = useState<{ path: string; label: string; type: RuleFieldType }>({ path: '', label: '', type: 'string' });

  const createMutation = useMutation({
    mutationFn: () => adminApi.providers.checkTypes.create(providerCode, formData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['provider', providerCode] });
      onClose();
    },
  });

  const addRuleField = () => {
    if (newField.path && newField.label) {
      setFormData({
        ...formData,
        ruleFields: [...formData.ruleFields, { ...newField }],
      });
      setNewField({ path: '', label: '', type: 'string' });
    }
  };

  const removeRuleField = (index: number) => {
    setFormData({
      ...formData,
      ruleFields: formData.ruleFields.filter((_, i) => i !== index),
    });
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-6 max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto shadow-2xl">
        <h3 className="text-lg font-semibold text-white mb-4">Add Check Type</h3>

        <div className="space-y-4">
          <div>
            <label className="label">Check Type Code</label>
            <input
              type="text"
              className="input"
              value={formData.code}
              onChange={(e) => setFormData({ ...formData, code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })}
              placeholder="e.g., credit_report"
            />
          </div>

          <div>
            <label className="label">Display Name</label>
            <input
              type="text"
              className="input"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g., Credit Report"
            />
          </div>

          <div>
            <label className="label">Description</label>
            <textarea
              className="input"
              rows={2}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="label">HTTP Method</label>
              <select
                className="input"
                value={formData.endpointConfig.method}
                onChange={(e) => setFormData({
                  ...formData,
                  endpointConfig: { ...formData.endpointConfig, method: e.target.value as any }
                })}
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="PATCH">PATCH</option>
              </select>
            </div>

            <div className="col-span-2">
              <label className="label">Endpoint Path</label>
              <input
                type="text"
                className="input font-mono text-sm"
                value={formData.endpointConfig.path}
                onChange={(e) => setFormData({
                  ...formData,
                  endpointConfig: { ...formData.endpointConfig, path: e.target.value }
                })}
                placeholder="/credit/report"
              />
            </div>
          </div>

          {/* Rule Fields Section */}
          <div className="border-t border-slate-700/50 pt-4">
            <h4 className="font-medium text-white mb-2">Rule Fields</h4>
            <p className="text-xs text-slate-400 mb-3">
              Define the response fields that can be used in workflow decision rules.
              Use the path from the API response (e.g., "crCapital", "status.id").
            </p>

            {/* Existing Fields */}
            {formData.ruleFields.length > 0 && (
              <div className="space-y-2 mb-3">
                {formData.ruleFields.map((field, index) => (
                  <div key={index} className="flex items-center gap-2 bg-slate-700/30 p-2 rounded-lg border border-slate-600/30">
                    <code className="text-purple-400 text-sm flex-1 truncate">{field.path}</code>
                    <span className="text-slate-300 flex-1 truncate">{field.label}</span>
                    <span className="text-slate-500 text-xs w-20">{field.type}</span>
                    <button
                      type="button"
                      onClick={() => removeRuleField(index)}
                      className="text-red-400 hover:text-red-300 p-1"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Add New Field */}
            <div className="flex gap-2">
              <input
                type="text"
                className="input font-mono text-sm flex-1"
                value={newField.path}
                onChange={(e) => setNewField({ ...newField, path: e.target.value })}
                placeholder="e.g., crCapital"
              />
              <input
                type="text"
                className="input flex-1"
                value={newField.label}
                onChange={(e) => setNewField({ ...newField, label: e.target.value })}
                placeholder="e.g., CR Capital"
              />
              <select
                className="input w-28"
                value={newField.type}
                onChange={(e) => setNewField({ ...newField, type: e.target.value as RuleFieldType })}
              >
                <option value="string">String</option>
                <option value="number">Number</option>
                <option value="boolean">Boolean</option>
                <option value="array">Array</option>
              </select>
              <button
                type="button"
                onClick={addRuleField}
                disabled={!newField.path || !newField.label}
                className="btn-secondary text-sm px-3"
              >
                Add
              </button>
            </div>
          </div>
        </div>

        {createMutation.isError && (
          <div className="mt-4 p-3 bg-red-500/20 border border-red-500/30 rounded-lg text-sm text-red-300">
            {(createMutation.error as Error).message}
          </div>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button
            onClick={() => createMutation.mutate()}
            className="btn-primary"
            disabled={createMutation.isPending || !formData.code || !formData.name}
          >
            {createMutation.isPending ? 'Creating...' : 'Create Check Type'}
          </button>
        </div>
      </div>
    </div>
  );
}

// Edit Check Type Modal
function EditCheckTypeModal({
  providerCode,
  checkType,
  onClose,
}: {
  providerCode: string;
  checkType: NonNullable<Provider['checkTypes']>[0];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  // Helper function to infer input fields from endpoint config
  const inferInputFieldsFromEndpointConfig = (endpointConfig: EndpointConfig | undefined): InputField[] => {
    const fields: InputField[] = [];
    const seen = new Set<string>();

    if (!endpointConfig) return fields;

    // Extract from body template
    if (endpointConfig.bodyTemplate) {
      const bodyStr = JSON.stringify(endpointConfig.bodyTemplate);
      const matches = bodyStr.match(/\{\{(\w+)\}\}/g) || [];
      matches.forEach(match => {
        const name = match.replace(/\{\{|\}\}/g, '');
        if (!seen.has(name)) {
          seen.add(name);
          fields.push({
            name,
            label: name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
            type: 'text',
            required: true,
            placeholder: getPlaceholderForField(name),
          });
        }
      });
    }

    // Extract from path
    if (endpointConfig.path) {
      const pathMatches = endpointConfig.path.match(/\{\{(\w+)\}\}|\{(\w+)\}/g) || [];
      pathMatches.forEach(match => {
        const name = match.replace(/\{\{|\}\}|\{|\}/g, '');
        if (!seen.has(name)) {
          seen.add(name);
          fields.push({
            name,
            label: name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
            type: 'text',
            required: true,
            placeholder: getPlaceholderForField(name),
          });
        }
      });
    }

    // Extract from query template
    if (endpointConfig.queryTemplate) {
      Object.values(endpointConfig.queryTemplate).forEach(value => {
        const valueStr = String(value);
        const matches = valueStr.match(/\{\{(\w+)\}\}/g) || [];
        matches.forEach(match => {
          const name = match.replace(/\{\{|\}\}/g, '');
          if (!seen.has(name)) {
            seen.add(name);
            fields.push({
              name,
              label: name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
              type: 'text',
              required: true,
              placeholder: getPlaceholderForField(name),
            });
          }
        });
      });
    }

    return fields;
  };

  // Helper to generate smart placeholders based on field name
  const getPlaceholderForField = (fieldName: string): string => {
    const lower = fieldName.toLowerCase();
    if (lower.includes('phone')) return '+966508665562';
    if (lower.includes('cr') || lower.includes('commercial')) return '7013995753';
    if (lower.includes('id') || lower.includes('number')) return '1234567890';
    if (lower.includes('country')) return 'SA';
    if (lower.includes('email')) return 'user@example.com';
    if (lower.includes('date')) return '2024-01-15';
    return `Enter ${fieldName}`;
  };

  // Initialize input fields from checkType or infer from endpoint config
  const initialInputFields = checkType.inputFields && checkType.inputFields.length > 0
    ? checkType.inputFields
    : inferInputFieldsFromEndpointConfig(checkType.endpointConfig);

  const [formData, setFormData] = useState({
    name: checkType.name,
    description: checkType.description || '',
    isActive: checkType.isActive,
    endpointConfig: checkType.endpointConfig || {
      method: 'GET' as const,
      path: '',
      fieldMappings: [],
    },
    inputFields: initialInputFields,
    ruleFields: checkType.ruleFields || [],
    sampleResponse: checkType.sampleResponse || {},
  });

  const [newField, setNewField] = useState<{ path: string; label: string; type: RuleFieldType }>({ path: '', label: '', type: 'string' });

  // Re-infer input fields from endpoint config
  const handleReInferInputFields = () => {
    const inferred = inferInputFieldsFromEndpointConfig(formData.endpointConfig);
    setFormData({ ...formData, inputFields: inferred });
  };

  // Update a specific input field
  const updateInputField = (index: number, updates: Partial<InputField>) => {
    const updatedFields = [...formData.inputFields];
    updatedFields[index] = { ...updatedFields[index], ...updates };
    setFormData({ ...formData, inputFields: updatedFields });
  };

  // Remove an input field
  const removeInputField = (index: number) => {
    setFormData({
      ...formData,
      inputFields: formData.inputFields.filter((_, i) => i !== index),
    });
  };

  // Sample Response editing state
  const [sampleResponseText, setSampleResponseText] = useState<string>(
    JSON.stringify(checkType.sampleResponse || {}, null, 2)
  );
  const [jsonError, setJsonError] = useState<string | null>(null);

  const updateMutation = useMutation({
    mutationFn: () => adminApi.providers.checkTypes.update(providerCode, checkType.code, formData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['provider', providerCode] });
      onClose();
    },
  });

  const addRuleField = () => {
    if (newField.path && newField.label) {
      setFormData({
        ...formData,
        ruleFields: [...formData.ruleFields, { ...newField }],
      });
      setNewField({ path: '', label: '', type: 'string' });
    }
  };

  const removeRuleField = (index: number) => {
    setFormData({
      ...formData,
      ruleFields: formData.ruleFields.filter((_, i) => i !== index),
    });
  };

  const handleSampleResponseChange = (value: string) => {
    setSampleResponseText(value);
    try {
      const parsed = JSON.parse(value);
      setFormData({ ...formData, sampleResponse: parsed });
      setJsonError(null);
    } catch {
      setJsonError('Invalid JSON format');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-6 max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto shadow-2xl">
        <h3 className="text-lg font-semibold text-white mb-4">
          Edit Check Type: {checkType.name}
        </h3>

        <div className="space-y-6">
          {/* Basic Info */}
          <div className="space-y-4">
            <div>
              <label className="label">Display Name</label>
              <input
                type="text"
                className="input"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>

            <div>
              <label className="label">Description</label>
              <textarea
                className="input"
                rows={2}
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              />
            </div>

            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="checkTypeActive"
                checked={formData.isActive}
                onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                className="h-4 w-4 text-purple-600 bg-slate-700 border-slate-600 rounded focus:ring-purple-500 focus:ring-offset-slate-800"
              />
              <label htmlFor="checkTypeActive" className="text-sm text-slate-300">
                Check type is active
              </label>
            </div>
          </div>

          {/* Endpoint Config */}
          <div className="border-t border-slate-700/50 pt-4">
            <h4 className="font-medium text-white mb-3">Endpoint Configuration</h4>

            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="label">Method</label>
                <select
                  className="input"
                  value={formData.endpointConfig.method}
                  onChange={(e) => setFormData({
                    ...formData,
                    endpointConfig: { ...formData.endpointConfig, method: e.target.value as any }
                  })}
                >
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                  <option value="PUT">PUT</option>
                  <option value="PATCH">PATCH</option>
                </select>
              </div>

              <div className="col-span-2">
                <label className="label">Path</label>
                <input
                  type="text"
                  className="input font-mono text-sm"
                  value={formData.endpointConfig.path}
                  onChange={(e) => setFormData({
                    ...formData,
                    endpointConfig: { ...formData.endpointConfig, path: e.target.value }
                  })}
                />
              </div>
            </div>
          </div>

          {/* Input Parameters */}
          <div className="border-t border-slate-700/50 pt-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h4 className="font-medium text-white">Input Parameters</h4>
                <p className="text-xs text-slate-400 mt-1">
                  Configure the input fields required when testing this check type.
                </p>
              </div>
              <button
                type="button"
                onClick={handleReInferInputFields}
                className="text-xs text-purple-400 hover:text-purple-300 flex items-center gap-1"
              >
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                Re-infer from Endpoint
              </button>
            </div>

            {formData.inputFields.length === 0 ? (
              <div className="text-sm text-slate-500 italic py-4 text-center bg-slate-800/30 rounded-lg border border-dashed border-slate-700">
                No input parameters detected. Click "Re-infer from Endpoint" or add parameters manually.
              </div>
            ) : (
              <div className="space-y-3">
                {formData.inputFields.map((field, index) => (
                  <div key={index} className="p-3 bg-slate-700/30 rounded-lg border border-slate-600/30">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-mono text-sm text-purple-300">{field.name}</span>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={field.required}
                            onChange={(e) => updateInputField(index, { required: e.target.checked })}
                            className="h-3.5 w-3.5 text-purple-600 bg-slate-700 border-slate-600 rounded focus:ring-purple-500 focus:ring-offset-slate-800"
                          />
                          Required
                        </label>
                        <button
                          type="button"
                          onClick={() => removeInputField(index)}
                          className="text-red-400 hover:text-red-300 p-1 transition-colors"
                          title="Remove parameter"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        className="input text-sm"
                        value={field.label}
                        onChange={(e) => updateInputField(index, { label: e.target.value })}
                        placeholder="Display Label"
                      />
                      <input
                        type="text"
                        className="input text-sm"
                        value={field.placeholder || ''}
                        onChange={(e) => updateInputField(index, { placeholder: e.target.value })}
                        placeholder="Placeholder text"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Rule Fields */}
          <div className="border-t border-slate-700/50 pt-4">
            <h4 className="font-medium text-white mb-3">Rule Fields</h4>
            <p className="text-sm text-slate-400 mb-4">
              Define the response fields that can be used in workflow decision rules.
              Use the path from the API response (e.g., "crCapital", "status.id").
            </p>

            {/* Existing Fields - Now Editable */}
            {formData.ruleFields.length > 0 && (
              <div className="space-y-2 mb-4">
                {formData.ruleFields.map((field, index) => (
                  <div key={index} className="flex items-center gap-2 bg-slate-700/30 p-2 rounded-lg border border-slate-600/30">
                    <input
                      type="text"
                      className="input font-mono text-sm flex-1"
                      value={field.path}
                      onChange={(e) => {
                        const updatedFields = [...formData.ruleFields];
                        updatedFields[index] = { ...field, path: e.target.value };
                        setFormData({ ...formData, ruleFields: updatedFields });
                      }}
                      placeholder="e.g., crCapital"
                    />
                    <input
                      type="text"
                      className="input flex-1"
                      value={field.label}
                      onChange={(e) => {
                        const updatedFields = [...formData.ruleFields];
                        updatedFields[index] = { ...field, label: e.target.value };
                        setFormData({ ...formData, ruleFields: updatedFields });
                      }}
                      placeholder="e.g., CR Capital"
                    />
                    <select
                      className="input w-32"
                      value={field.type}
                      onChange={(e) => {
                        const updatedFields = [...formData.ruleFields];
                        updatedFields[index] = { ...field, type: e.target.value as RuleFieldType };
                        setFormData({ ...formData, ruleFields: updatedFields });
                      }}
                    >
                      <option value="string">String</option>
                      <option value="number">Number</option>
                      <option value="boolean">Boolean</option>
                      <option value="array">Array</option>
                      <option value="date">Date</option>
                    </select>
                    <button
                      onClick={() => removeRuleField(index)}
                      className="text-red-400 hover:text-red-300 p-1 transition-colors"
                      title="Remove field"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Add New Field */}
            <div className="flex gap-2">
              <input
                type="text"
                className="input flex-1"
                value={newField.path}
                onChange={(e) => setNewField({ ...newField, path: e.target.value })}
                placeholder="e.g., crCapital"
              />
              <input
                type="text"
                className="input flex-1"
                value={newField.label}
                onChange={(e) => setNewField({ ...newField, label: e.target.value })}
                placeholder="e.g., CR Capital"
              />
              <select
                className="input w-32"
                value={newField.type}
                onChange={(e) => setNewField({ ...newField, type: e.target.value as RuleFieldType })}
              >
                <option value="string">String</option>
                <option value="number">Number</option>
                <option value="boolean">Boolean</option>
                <option value="array">Array</option>
                <option value="date">Date</option>
              </select>
              <button
                onClick={addRuleField}
                className="btn-secondary"
                disabled={!newField.path || !newField.label}
              >
                Add
              </button>
            </div>
          </div>

          {/* Sample Response Section */}
          <div className="border-t border-slate-700/50 pt-4">
            <h4 className="font-medium text-white mb-2">Sample Response</h4>
            <p className="text-sm text-slate-400 mb-3">
              This JSON represents a typical API response. Customers use it to test their rules instantly without making real API calls.
            </p>
            <textarea
              className={`w-full h-48 font-mono text-xs bg-slate-900 border rounded-lg p-3 text-slate-300 ${
                jsonError ? 'border-red-500' : 'border-slate-600'
              } focus:outline-none focus:ring-2 focus:ring-purple-500`}
              value={sampleResponseText}
              onChange={(e) => handleSampleResponseChange(e.target.value)}
              placeholder='{"crNumber": "7013995753", "status": {"id": 1, "name": "Active"}}'
            />
            {jsonError && (
              <p className="text-xs text-red-400 mt-1">{jsonError}</p>
            )}
          </div>
        </div>

        {updateMutation.isError && (
          <div className="mt-4 p-3 bg-red-500/20 border border-red-500/30 rounded-lg text-sm text-red-300">
            {(updateMutation.error as Error).message}
          </div>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button
            onClick={() => updateMutation.mutate()}
            className="btn-primary"
            disabled={updateMutation.isPending}
          >
            {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}

// Helper to convert field names like "api_key" to "API Key"
function fieldNameToLabel(fieldName: string): string {
  return fieldName
    .replace(/[_-]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

// Fetch Sample Response Modal
function FetchSampleResponseModal({
  providerCode,
  checkType,
  credentialSchema,
  apiConfig,
  onClose,
  onSaved,
}: {
  providerCode: string;
  checkType: { code: string; name: string; endpointConfig?: EndpointConfig; sampleResponse?: Record<string, unknown>; inputFields?: InputField[] };
  credentialSchema: Record<string, unknown>;
  apiConfig?: ProviderApiConfig;
  onClose: () => void;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [inputParams, setInputParams] = useState<Record<string, string>>({});
  const [testResult, setTestResult] = useState<{
    success: boolean;
    rawResponse?: unknown;
    error?: string;
    latencyMs: number;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Get credential fields - first from schema, fallback to inferring from apiConfig
  const credentialFields = (() => {
    // First try explicit credentialSchema
    const schemaProperties = (credentialSchema as any)?.properties || credentialSchema || {};
    const requiredFields: string[] = (credentialSchema as any)?.required || [];

    const fromSchema = Object.entries(schemaProperties)
      .filter(([key]) => key !== 'required' && key !== 'properties')
      .map(([key, config]) => ({
        key,
        label: (config as any)?.label || fieldNameToLabel(key),
        required: requiredFields.includes(key) || (config as any)?.required || false,
        type: (config as any)?.type || 'password',
      }));

    if (fromSchema.length > 0) {
      return fromSchema;
    }

    // Fallback: infer from apiConfig.auth.valueTemplate
    if (apiConfig?.auth?.valueTemplate) {
      const placeholders = apiConfig.auth.valueTemplate.match(/\{\{(\w+)\}\}/g) || [];
      return placeholders.map(p => {
        const key = p.replace(/\{\{|\}\}/g, '');
        return {
          key,
          label: fieldNameToLabel(key),
          required: true,
          type: 'password' as const,
        };
      });
    }

    return [];
  })();

  // Track whether credentials were inferred (for UI messaging)
  const credentialsInferred = credentialFields.length > 0 &&
    !((credentialSchema as any)?.properties || Object.keys(credentialSchema || {}).length > 0);

  // Get input fields - use configured inputFields if available, otherwise infer from endpoint config
  const inputFields: { key: string; label: string; required: boolean; placeholder?: string }[] = (() => {
    // If checkType has configured inputFields, use those
    if (checkType.inputFields && checkType.inputFields.length > 0) {
      return checkType.inputFields.map(f => ({
        key: f.name,
        label: f.label || f.name,
        required: f.required,
        placeholder: f.placeholder,
      }));
    }

    // Fallback: infer from endpoint config (backward compatibility)
    const inferred: { key: string; label: string; required: boolean; placeholder?: string }[] = [];

    if (checkType.endpointConfig?.bodyTemplate) {
      const bodyStr = JSON.stringify(checkType.endpointConfig.bodyTemplate);
      const matches = bodyStr.match(/\{\{(\w+)\}\}/g) || [];
      matches.forEach((match) => {
        const fieldName = match.replace(/\{\{|\}\}/g, '');
        if (!inferred.find(f => f.key === fieldName) && !credentialSchema[fieldName]) {
          inferred.push({ key: fieldName, label: fieldName, required: true });
        }
      });
    }

    if (checkType.endpointConfig?.path) {
      const pathMatches = checkType.endpointConfig.path.match(/\{\{(\w+)\}\}|\{(\w+)\}/g) || [];
      pathMatches.forEach((match) => {
        const fieldName = match.replace(/\{\{|\}\}|\{|\}/g, '');
        if (!inferred.find(f => f.key === fieldName) && !credentialSchema[fieldName]) {
          inferred.push({ key: fieldName, label: fieldName, required: true });
        }
      });
    }

    if (checkType.endpointConfig?.queryTemplate) {
      Object.values(checkType.endpointConfig.queryTemplate).forEach((template) => {
        const matches = template.match(/\{\{(\w+)\}\}|\{(\w+)\}/g) || [];
        matches.forEach((match) => {
          const fieldName = match.replace(/\{\{|\}\}|\{|\}/g, '');
          if (!inferred.find(f => f.key === fieldName) && !credentialSchema[fieldName]) {
            inferred.push({ key: fieldName, label: fieldName, required: true });
          }
        });
      });
    }

    return inferred;
  })();

  const handleTest = async () => {
    setIsLoading(true);
    setTestResult(null);
    try {
      const result = await adminApi.providers.checkTypes.testAndFetchSample(
        providerCode,
        checkType.code,
        credentials,
        inputParams
      );
      setTestResult(result);
    } catch (error: any) {
      setTestResult({
        success: false,
        error: error.response?.data?.message || error.message || 'Request failed',
        latencyMs: 0,
      });
    }
    setIsLoading(false);
  };

  const handleSave = async () => {
    if (!testResult?.rawResponse) return;
    setIsSaving(true);
    try {
      await adminApi.providers.checkTypes.update(providerCode, checkType.code, {
        sampleResponse: testResult.rawResponse as Record<string, unknown>,
      });
      queryClient.invalidateQueries({ queryKey: ['provider', providerCode] });
      setSaveSuccess(true);
      // Auto-close after 1.5 seconds
      setTimeout(() => {
        onSaved();
        onClose();
      }, 1500);
    } catch (error: any) {
      alert('Failed to save: ' + (error.message || 'Unknown error'));
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-xl font-bold text-white">Fetch Sample Response</h2>
            <p className="text-sm text-slate-400 mt-1">{checkType.name}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white text-2xl">
            ×
          </button>
        </div>

        {/* Current Sample Preview (if exists) */}
        {checkType.sampleResponse && Object.keys(checkType.sampleResponse).length > 0 && !testResult && (
          <div className="mb-6 bg-slate-700/30 border border-slate-600 rounded-lg p-4">
            <h4 className="text-sm font-medium text-slate-300 mb-2">Current Sample Response</h4>
            <pre className="text-xs text-slate-400 overflow-auto max-h-32 font-mono bg-slate-900/50 p-2 rounded">
              {JSON.stringify(checkType.sampleResponse, null, 2)}
            </pre>
          </div>
        )}

        {/* No Credentials Configured Warning */}
        {credentialFields.length === 0 && (
          <div className="mb-6 bg-amber-500/10 border border-amber-500/30 rounded-lg p-4">
            <div className="flex items-start gap-3">
              <span className="text-amber-400 text-xl">⚠️</span>
              <div>
                <h3 className="text-sm font-medium text-amber-300 mb-2">Credentials Not Configured</h3>
                <p className="text-sm text-amber-200/80 mb-3">
                  This provider doesn't have API credentials configured. To fetch a sample response, you need to:
                </p>
                <ol className="text-sm text-amber-200/80 list-decimal list-inside space-y-1 mb-4">
                  <li>Re-import the provider from its definition (YAML, JSON, or URL)</li>
                  <li>Ensure the import includes a <code className="bg-slate-700 px-1 rounded">credentialSchema</code> section</li>
                  <li>Return here and try again</li>
                </ol>
                <p className="text-xs text-slate-400">
                  Alternatively, you can manually enter a sample response in the Edit Check Type modal.
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <button onClick={onClose} className="btn-secondary">
                Close
              </button>
            </div>
          </div>
        )}

        {/* Credentials Section */}
        {credentialFields.length > 0 && (
          <div className="mb-6">
            <h3 className="text-sm font-medium text-white mb-3">API Credentials</h3>
            <p className="text-xs text-slate-400 mb-3">
              These credentials are used once for this test and are not stored.
            </p>
            {credentialsInferred && (
              <p className="text-xs text-blue-400 mb-3">
                ℹ️ Credentials inferred from API Configuration auth settings
              </p>
            )}
            <div className="space-y-3">
              {credentialFields.map((field) => (
                <div key={field.key}>
                  <label className="block text-sm text-slate-300 mb-1">
                    {field.label} {field.required && <span className="text-red-400">*</span>}
                  </label>
                  <input
                    type={field.type === 'password' ? 'password' : 'text'}
                    className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
                    value={credentials[field.key] || ''}
                    onChange={(e) => setCredentials({ ...credentials, [field.key]: e.target.value })}
                    placeholder={`Enter ${field.label.toLowerCase()}`}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Only show input params and test button if credentials are configured */}
        {credentialFields.length > 0 && (
          <>
            {/* Input Parameters Section */}
            {inputFields.length > 0 && (
              <div className="mb-6">
                <h3 className="text-sm font-medium text-white mb-3">Input Parameters</h3>
                <div className="space-y-3">
                  {inputFields.map((field) => (
                    <div key={field.key}>
                      <label className="block text-sm text-slate-300 mb-1">
                        {field.label} {field.required && <span className="text-red-400">*</span>}
                        {!field.required && <span className="text-slate-500 text-xs ml-1">(optional)</span>}
                      </label>
                      <input
                        type="text"
                        className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
                        value={inputParams[field.key] || ''}
                        onChange={(e) => setInputParams({ ...inputParams, [field.key]: e.target.value })}
                        placeholder={field.placeholder || `Enter ${field.label}`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Test Button */}
            <div className="flex gap-3 mb-6">
              <button
                onClick={handleTest}
                disabled={isLoading}
                className="btn-primary flex items-center gap-2"
              >
                {isLoading ? (
                  <>
                    <span className="animate-spin">⏳</span>
                    Testing...
                  </>
                ) : (
                  <>
                    🔄 Test API
                  </>
                )}
              </button>
              <button onClick={onClose} className="btn-secondary">
                Cancel
              </button>
            </div>
          </>
        )}

        {/* Test Result */}
        {testResult && (
          <div className={`border rounded-lg p-4 ${
            testResult.success
              ? 'bg-green-500/10 border-green-500/30'
              : 'bg-red-500/10 border-red-500/30'
          }`}>
            {testResult.success ? (
              <>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-green-400 font-medium">✓ Success ({testResult.latencyMs}ms)</span>
                </div>
                <div className="bg-slate-900 rounded-lg p-3 max-h-64 overflow-auto">
                  <pre className="text-xs text-slate-300 font-mono whitespace-pre-wrap">
                    {JSON.stringify(testResult.rawResponse, null, 2)}
                  </pre>
                </div>
                {saveSuccess ? (
                  <div className="mt-4 bg-green-500/20 border border-green-500/30 rounded-lg p-4 text-center">
                    <span className="text-green-400 text-lg">✅ Sample Response Saved!</span>
                    <p className="text-sm text-green-300 mt-1">Closing...</p>
                  </div>
                ) : (
                  <button
                    onClick={handleSave}
                    disabled={isSaving}
                    className="mt-4 btn-primary w-full"
                  >
                    {isSaving ? 'Saving...' : '💾 Save as Sample Response'}
                  </button>
                )}
              </>
            ) : (
              <div className="text-red-400">
                <span className="font-medium">✗ Error</span>
                <p className="text-sm mt-1">{testResult.error}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
