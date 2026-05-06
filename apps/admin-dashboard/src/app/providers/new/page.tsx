'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { adminApi, ParsedDocument, ExtractedProviderConfig } from '@/lib/api';
import { DocumentUploader } from '@/components/DocumentUploader';
import { ExtractionPreview } from '@/components/ExtractionPreview';

type Step = 'method' | 'upload' | 'preview' | 'manual' | 'review';

export default function NewProviderPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>('method');
  const [parseResult, setParseResult] = useState<ParsedDocument | null>(null);
  const [extractedConfig, setExtractedConfig] = useState<ExtractedProviderConfig | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form state for manual entry / review
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    category: 'custom',
    description: '',
    baseUrl: '',
    authType: 'api_key' as 'api_key' | 'bearer' | 'basic' | 'oauth2' | 'custom',
    authLocation: 'header' as 'header' | 'query' | 'body',
    authKeyName: '',
  });

  const createMutation = useMutation({
    mutationFn: (data: typeof formData & {
      apiConfig?: any;
      extractedEndpoints?: any[];
      extractedAuth?: {
        authType?: 'api_key' | 'bearer' | 'basic' | 'oauth2' | 'custom';
        authLocation?: 'header' | 'query' | 'body';
        authKeyName?: string;
      };
    }) =>
      adminApi.providers.create({
        code: data.code,
        name: data.name,
        category: data.category,
        description: data.description,
        apiConfig: data.apiConfig,
        extractedEndpoints: data.extractedEndpoints,
        extractedAuth: data.extractedAuth,
      }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['providers'] });
      // Show success message with check types count
      router.push(`/providers/${result.code}`);
    },
    onError: (err) => {
      setError((err as Error).message);
    },
  });

  const handleParseComplete = (result: ParsedDocument) => {
    setParseResult(result);
    setError(null);
    if (result.extractedConfig) {
      // Pre-fill form with extracted data
      const config = result.extractedConfig;
      setFormData((prev) => ({
        ...prev,
        name: config.providerName || prev.name,
        baseUrl: config.baseUrl || prev.baseUrl,
        authType: config.authType || prev.authType,
        authLocation: config.authLocation || prev.authLocation,
        authKeyName: config.authKeyName || prev.authKeyName,
      }));
    }
    setStep('preview');
  };

  const handleApplyConfig = (config: ExtractedProviderConfig) => {
    setExtractedConfig(config);
    // Update form with config
    setFormData((prev) => ({
      ...prev,
      name: config.providerName || prev.name,
      baseUrl: config.baseUrl || prev.baseUrl,
      authType: config.authType || prev.authType,
      authLocation: config.authLocation || prev.authLocation,
      authKeyName: config.authKeyName || prev.authKeyName,
    }));
    setStep('review');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Build API config with auth settings
    const apiConfig = {
      baseUrl: formData.baseUrl,
      auth: {
        type: formData.authType,
        location: formData.authLocation,
        keyName: formData.authKeyName || undefined,
        // Generate value template based on auth type
        valueTemplate: formData.authType === 'bearer'
          ? 'Bearer {{api_key}}'
          : formData.authType === 'basic'
          ? 'Basic {{credentials}}'
          : undefined,
      },
    };

    // Pass extracted auth config for the backend to build complete api_config
    const extractedAuth = extractedConfig ? {
      authType: extractedConfig.authType,
      authLocation: extractedConfig.authLocation,
      authKeyName: extractedConfig.authKeyName,
    } : undefined;

    createMutation.mutate({
      ...formData,
      apiConfig,
      // Pass extracted endpoints to automatically create check types
      extractedEndpoints: extractedConfig?.endpoints,
      // Pass extracted auth config so backend can build complete api_config
      extractedAuth,
    });
  };

  return (
    <div className="max-w-4xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-2 text-sm text-slate-400 mb-2">
          <Link href="/providers" className="hover:text-slate-300">
            Providers
          </Link>
          <span>/</span>
          <span>New Provider</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-100">Add New Provider</h1>
        <p className="text-slate-400 mt-1">
          Configure a new API provider for verification checks
        </p>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="mb-6 p-4 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                clipRule="evenodd"
              />
            </svg>
            <span>{error}</span>
          </div>
        </div>
      )}

      {/* Step: Choose Method */}
      {step === 'method' && (
        <div className="space-y-6">
          <div className="glass-card">
            <h2 className="text-lg font-semibold text-slate-100 mb-4">
              How would you like to configure this provider?
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <button
                onClick={() => setStep('upload')}
                className="p-6 border-2 border-slate-700/50 rounded-lg hover:border-purple-500/50 hover:bg-purple-500/5 transition-colors text-left"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 bg-purple-500/20 rounded-lg flex items-center justify-center">
                    <svg
                      className="w-6 h-6 text-purple-400"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                      />
                    </svg>
                  </div>
                  <span className="font-medium text-slate-100">Upload Documentation</span>
                </div>
                <p className="text-sm text-slate-400">
                  Upload API documentation (OpenAPI, PDF, Word) and let us automatically extract
                  the configuration.
                </p>
                <span className="inline-block mt-3 text-xs text-purple-400 font-medium">
                  Recommended for OpenAPI specs
                </span>
              </button>

              <button
                onClick={() => setStep('manual')}
                className="p-6 border-2 border-slate-700/50 rounded-lg hover:border-purple-500/50 hover:bg-purple-500/5 transition-colors text-left"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 bg-slate-700/50 rounded-lg flex items-center justify-center">
                    <svg
                      className="w-6 h-6 text-slate-400"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                      />
                    </svg>
                  </div>
                  <span className="font-medium text-slate-100">Manual Configuration</span>
                </div>
                <p className="text-sm text-slate-400">
                  Enter all configuration details manually. Best when you have specific requirements.
                </p>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step: Upload Documentation */}
      {step === 'upload' && (
        <div className="space-y-6">
          <div className="glass-card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-100">Upload API Documentation</h2>
              <button
                onClick={() => setStep('method')}
                className="text-sm text-slate-400 hover:text-slate-300"
              >
                Back
              </button>
            </div>
            <DocumentUploader
              onParseComplete={handleParseComplete}
              onError={(err) => setError(err)}
            />
          </div>
        </div>
      )}

      {/* Step: Preview Extraction */}
      {step === 'preview' && parseResult && (
        <div className="glass-card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-slate-100">Review Extracted Configuration</h2>
            <button
              onClick={() => setStep('upload')}
              className="text-sm text-slate-400 hover:text-slate-300"
            >
              Upload Different File
            </button>
          </div>
          <ExtractionPreview
            result={parseResult}
            onApply={handleApplyConfig}
            onCancel={() => setStep('upload')}
          />
        </div>
      )}

      {/* Step: Manual Entry / Review */}
      {(step === 'manual' || step === 'review') && (
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="glass-card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-100">
                {step === 'review' ? 'Review & Finalize' : 'Provider Configuration'}
              </h2>
              {step === 'manual' && (
                <button
                  type="button"
                  onClick={() => setStep('method')}
                  className="text-sm text-slate-400 hover:text-slate-300"
                >
                  Back
                </button>
              )}
            </div>

            {step === 'review' && extractedConfig && (
              <div className="mb-6 p-4 bg-green-500/10 border border-green-500/30 rounded-lg">
                <div className="flex items-center gap-2 text-green-400">
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <span className="font-medium">
                    Configuration extracted from documentation with {extractedConfig.endpoints.length} endpoints
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="label">
                  Provider Code <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={formData.code}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
                    })
                  }
                  className="input"
                  placeholder="e.g., my_provider"
                  required
                />
                <p className="text-xs text-slate-500 mt-1">Lowercase with underscores only</p>
              </div>

              <div>
                <label className="label">
                  Display Name <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="input"
                  placeholder="e.g., My Provider API"
                  required
                />
              </div>

              <div>
                <label className="label">Category</label>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="select"
                >
                  <option value="credit">Credit Bureau</option>
                  <option value="identity">Identity Verification</option>
                  <option value="aml">AML/Sanctions</option>
                  <option value="fraud">Fraud Detection</option>
                  <option value="custom">Custom</option>
                </select>
              </div>

              <div>
                <label className="label">Base URL</label>
                <input
                  type="url"
                  value={formData.baseUrl}
                  onChange={(e) => setFormData({ ...formData, baseUrl: e.target.value })}
                  className="input"
                  placeholder="https://api.example.com"
                />
              </div>

              <div className="md:col-span-2">
                <label className="label">Description</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="input"
                  rows={2}
                  placeholder="Brief description of this provider..."
                />
              </div>
            </div>
          </div>

          {/* Authentication Section */}
          <div className="glass-card">
            <h3 className="text-md font-semibold text-slate-100 mb-4">Authentication</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              <div>
                <label className="label">Auth Type</label>
                <select
                  value={formData.authType}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      authType: e.target.value as typeof formData.authType,
                    })
                  }
                  className="select"
                >
                  <option value="api_key">API Key</option>
                  <option value="bearer">Bearer Token</option>
                  <option value="basic">Basic Auth</option>
                  <option value="oauth2">OAuth 2.0</option>
                  <option value="custom">Custom</option>
                </select>
              </div>

              <div>
                <label className="label">Auth Location</label>
                <select
                  value={formData.authLocation}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      authLocation: e.target.value as typeof formData.authLocation,
                    })
                  }
                  className="select"
                >
                  <option value="header">Header</option>
                  <option value="query">Query Parameter</option>
                  <option value="body">Request Body</option>
                </select>
              </div>

              <div>
                <label className="label">
                  Auth Key/Header Name
                </label>
                <input
                  type="text"
                  value={formData.authKeyName}
                  onChange={(e) => setFormData({ ...formData, authKeyName: e.target.value })}
                  className="input"
                  placeholder="e.g., X-API-Key, Authorization"
                />
              </div>
            </div>
          </div>

          {/* Extracted Endpoints Summary */}
          {extractedConfig && extractedConfig.endpoints.length > 0 && (
            <div className="glass-card">
              <h3 className="text-md font-semibold text-slate-100 mb-4">
                Endpoints to Configure ({extractedConfig.endpoints.length})
              </h3>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {extractedConfig.endpoints.map((endpoint) => (
                  <div
                    key={endpoint.name}
                    className="flex items-center gap-3 p-2 bg-slate-800/50 rounded"
                  >
                    <span
                      className={`px-2 py-0.5 text-xs font-mono font-medium rounded ${
                        endpoint.method === 'GET'
                          ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                          : endpoint.method === 'POST'
                            ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                            : 'bg-slate-500/20 text-slate-400 border border-slate-500/30'
                      }`}
                    >
                      {endpoint.method}
                    </span>
                    <span className="font-mono text-sm text-slate-300">{endpoint.path}</span>
                    {endpoint.suggestedCheckType && (
                      <span className="ml-auto text-xs text-purple-400">
                        {endpoint.suggestedCheckType}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-500 mt-3">
                You can configure additional endpoints after creating the provider.
              </p>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 sm:gap-3">
            <Link href="/providers" className="btn-secondary">
              Cancel
            </Link>
            <button
              type="submit"
              disabled={createMutation.isPending || !formData.code || !formData.name}
              className="btn-primary"
            >
              {createMutation.isPending ? 'Creating...' : 'Create Provider'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
