'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useState, useEffect } from 'react';
import { ConfirmModal } from '@/components/ui/ConfirmModal';

interface CredentialField {
  key: string;
  label: string;
  type: string;
  required?: boolean;
  placeholder?: string;
  helpText?: string;
}

interface ProviderWithConfig {
  code: string;
  name: string;
  category: string;
  description?: string;
  isConfigured: boolean;
  status?: string;
  healthStatus?: string;
  credentialFields: CredentialField[];
  documentationUrl?: string;
}

type ConfigStep = 'credentials' | 'testing' | 'success';

export default function ProvidersPage() {
  const queryClient = useQueryClient();
  const [configuring, setConfiguring] = useState<ProviderWithConfig | null>(null);
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [environment, setEnvironment] = useState<'sandbox' | 'production'>('sandbox');
  const [configStep, setConfigStep] = useState<ConfigStep>('credentials');
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    latencyMs?: number;
    validationErrors?: string[];
  } | null>(null);
  const [showCredentials, setShowCredentials] = useState<Record<string, boolean>>({});
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [removeConfirm, setRemoveConfirm] = useState<{ code: string; name: string } | null>(null);

  const { data: providers, isLoading, error } = useQuery({
    queryKey: ['tenant-providers'],
    queryFn: () => api.providers.list(),
    retry: 1,
  });

  // Reset state when opening a new provider
  useEffect(() => {
    if (configuring) {
      setCredentials({});
      setTestResult(null);
      setConfigStep('credentials');
      setShowCredentials({});
      setValidationErrors({});
      setEnvironment('sandbox');
    }
  }, [configuring?.code]);

  const configureMutation = useMutation({
    mutationFn: ({ code, creds, env }: { code: string; creds: Record<string, string>; env: 'sandbox' | 'production' }) =>
      api.providers.configure(code, creds, { environment: env }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant-providers'] });
      setConfigStep('success');
    },
    onError: (error: any) => {
      setTestResult({ success: false, message: error.message || 'Failed to save credentials' });
      setConfigStep('credentials');
    },
  });

  const testBeforeSaveMutation = useMutation({
    mutationFn: ({ code, creds }: { code: string; creds: Record<string, string> }) =>
      api.providers.testCredentialsBeforeSave(code, creds),
    onSuccess: (result) => {
      setTestResult(result);
      if (result.success) {
        // Credentials work! Now save them
        if (configuring) {
          configureMutation.mutate({ code: configuring.code, creds: credentials, env: environment });
        }
      } else {
        setConfigStep('credentials');
      }
    },
    onError: (error: any) => {
      setTestResult({ success: false, message: error.message || 'Connection test failed' });
      setConfigStep('credentials');
    },
  });

  const testExistingMutation = useMutation({
    mutationFn: (code: string) => api.providers.testConnection(code),
    onSuccess: (result) => {
      setTestResult(result);
      queryClient.invalidateQueries({ queryKey: ['tenant-providers'] });
    },
    onError: (error: any) => {
      setTestResult({ success: false, message: error.message || 'Connection test failed' });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (code: string) => api.providers.remove(code),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant-providers'] });
      setTestResult({ success: true, message: 'Provider configuration removed' });
    },
  });

  const handleConfigure = (provider: ProviderWithConfig) => {
    setConfiguring(provider);
  };

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};

    if (configuring) {
      for (const field of configuring.credentialFields) {
        const value = credentials[field.key]?.trim() || '';
        if (field.required !== false && !value) {
          errors[field.key] = `${field.label} is required`;
        } else if (value && field.type === 'password' && value.length < 8) {
          errors[field.key] = `${field.label} seems too short`;
        }
      }
    }

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleTestAndSave = () => {
    if (!validateForm()) return;
    if (!configuring) return;

    setConfigStep('testing');
    setTestResult(null);
    testBeforeSaveMutation.mutate({ code: configuring.code, creds: credentials });
  };

  const handleSaveOnly = () => {
    if (!validateForm()) return;
    if (!configuring) return;

    configureMutation.mutate({ code: configuring.code, creds: credentials, env: environment });
  };

  const handleClose = () => {
    setConfiguring(null);
    setCredentials({});
    setTestResult(null);
    setConfigStep('credentials');
    setShowCredentials({});
    setValidationErrors({});
  };

  const toggleShowCredential = (key: string) => {
    setShowCredentials(prev => ({ ...prev, [key]: !prev[key] }));
  };

  if (isLoading) {
    return (
      <div className="animate-pulse">
        <div className="h-8 bg-slate-700 rounded w-48 mb-4"></div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="glass-card h-32 bg-slate-800/50"></div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="glass-card border-red-500/30 bg-red-500/10">
        <h3 className="font-semibold text-red-400">Error loading providers</h3>
        <p className="text-sm text-red-300 mt-1">{(error as Error).message}</p>
      </div>
    );
  }

  const getCategoryColor = (category: string) => {
    const colors: Record<string, string> = {
      credit_bureau: 'bg-blue-500/20 text-blue-400 border border-blue-500/30',
      credit: 'bg-blue-500/20 text-blue-400 border border-blue-500/30',
      identity: 'bg-purple-500/20 text-purple-400 border border-purple-500/30',
      aml: 'bg-orange-500/20 text-orange-400 border border-orange-500/30',
      fraud: 'bg-red-500/20 text-red-400 border border-red-500/30',
      custom: 'bg-slate-500/20 text-slate-400 border border-slate-500/30',
    };
    return colors[category] || colors.custom;
  };

  const getHealthIcon = (status?: string) => {
    if (status === 'healthy') return '🟢';
    if (status === 'unhealthy') return '🔴';
    return '⚪';
  };

  const getHealthLabel = (status?: string) => {
    if (status === 'healthy') return 'Connected';
    if (status === 'unhealthy') return 'Connection Issue';
    return 'Not Tested';
  };

  const configuredProviders = providers?.filter(p => p.isConfigured) || [];
  const availableProviders = providers?.filter(p => !p.isConfigured) || [];

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-100">Provider Settings</h1>
        <p className="text-slate-400 mt-1">
          Configure your BYOK (Bring Your Own Keys) credentials for verification providers
        </p>
      </div>

      {/* Configured Providers */}
      {configuredProviders.length > 0 && (
        <div className="mb-8">
          <h2 className="text-lg font-semibold text-slate-100 mb-4 flex items-center gap-2">
            <span className="text-green-400">✓</span> Configured Providers
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {configuredProviders.map((provider) => (
              <div key={provider.code} className="glass-card border-green-500/30 bg-gradient-to-br from-green-500/10 to-slate-800/50">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span title={getHealthLabel(provider.healthStatus)}>{getHealthIcon(provider.healthStatus)}</span>
                      <h3 className="font-semibold text-slate-100">{provider.name}</h3>
                    </div>
                    <span className={`inline-block mt-1 px-2 py-0.5 text-xs font-medium rounded ${getCategoryColor(provider.category)}`}>
                      {provider.category.replace('_', ' ')}
                    </span>
                    <p className="text-xs text-slate-500 mt-2">{getHealthLabel(provider.healthStatus)}</p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      onClick={() => {
                        setTestResult(null);
                        testExistingMutation.mutate(provider.code);
                      }}
                      className="btn-secondary text-xs"
                      disabled={testExistingMutation.isPending}
                    >
                      {testExistingMutation.isPending ? '...' : 'Test'}
                    </button>
                    <button
                      onClick={() => handleConfigure(provider)}
                      className="btn-secondary text-xs"
                    >
                      Update
                    </button>
                    <button
                      onClick={() => setRemoveConfirm({ code: provider.code, name: provider.name })}
                      className="text-xs text-red-400 hover:text-red-300 transition-colors"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Quick test result for configured providers */}
          {testResult && !configuring && (
            <div className={`mt-4 p-4 rounded-lg ${testResult.success ? 'bg-green-500/10 border border-green-500/30' : 'bg-red-500/10 border border-red-500/30'}`}>
              <div className="flex items-center gap-2">
                <span className="text-xl">{testResult.success ? '✅' : '❌'}</span>
                <div>
                  <p className={`font-medium ${testResult.success ? 'text-green-400' : 'text-red-400'}`}>
                    {testResult.message}
                  </p>
                  {testResult.latencyMs && (
                    <p className="text-xs text-slate-500 mt-1">Response time: {testResult.latencyMs}ms</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Available Providers */}
      <div>
        <h2 className="text-lg font-semibold text-slate-100 mb-4">
          {configuredProviders.length > 0 ? 'Available Providers' : 'All Providers'}
        </h2>
        {availableProviders.length === 0 ? (
          <div className="text-center py-8 text-slate-400">
            <p>All available providers have been configured!</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {availableProviders.map((provider) => (
              <div key={provider.code} className="glass-card hover:border-purple-500/50 transition-all">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-slate-100">{provider.name}</h3>
                      <span className={`px-2 py-0.5 text-xs font-medium rounded ${getCategoryColor(provider.category)}`}>
                        {provider.category.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-sm text-slate-400 mt-2">{provider.description}</p>
                    <p className="text-xs text-slate-500 mt-2">
                      Required: {provider.credentialFields.map(f => f.label).join(', ')}
                    </p>
                  </div>
                  <button
                    onClick={() => handleConfigure(provider)}
                    className="btn-primary text-sm"
                  >
                    Configure
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Configure Modal */}
      {configuring && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="glass-card max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col">
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-700/50 bg-gradient-to-r from-purple-500/10 to-slate-800/50">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-semibold text-slate-100">
                    Configure {configuring.name}
                  </h3>
                  <span className={`inline-block mt-1 px-2 py-0.5 text-xs font-medium rounded ${getCategoryColor(configuring.category)}`}>
                    {configuring.category.replace('_', ' ')}
                  </span>
                </div>
                <button
                  onClick={handleClose}
                  className="text-slate-400 hover:text-slate-200 text-xl transition-colors"
                >
                  ×
                </button>
              </div>
            </div>

            {/* Content - Scrollable */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {/* Step indicator */}
              <div className="flex items-center justify-center mb-6">
                <div className={`flex items-center ${configStep === 'credentials' ? 'text-purple-400' : 'text-green-400'}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                    configStep === 'credentials' ? 'bg-purple-500 text-white' : 'bg-green-500 text-white'
                  }`}>
                    {configStep === 'credentials' ? '1' : '✓'}
                  </div>
                  <span className="ml-2 text-sm font-medium">Credentials</span>
                </div>
                <div className="w-12 h-0.5 bg-slate-700 mx-2"></div>
                <div className={`flex items-center ${configStep === 'testing' ? 'text-purple-400' : configStep === 'success' ? 'text-green-400' : 'text-slate-500'}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                    configStep === 'testing' ? 'bg-purple-500 text-white' :
                    configStep === 'success' ? 'bg-green-500 text-white' : 'bg-slate-700'
                  }`}>
                    {configStep === 'success' ? '✓' : '2'}
                  </div>
                  <span className="ml-2 text-sm font-medium">Verify</span>
                </div>
              </div>

              {/* Credentials Step */}
              {configStep === 'credentials' && (
                <div className="space-y-4">
                  {/* Environment Selection */}
                  <div className="bg-slate-800/50 rounded-lg p-4">
                    <label className="block text-sm font-medium text-slate-300 mb-3">Environment</label>
                    <div className="flex gap-4">
                      <label className={`flex-1 cursor-pointer p-3 rounded-lg border-2 transition-colors ${
                        environment === 'sandbox' ? 'border-purple-500 bg-purple-500/10' : 'border-slate-700 hover:border-slate-600'
                      }`}>
                        <input
                          type="radio"
                          name="environment"
                          value="sandbox"
                          checked={environment === 'sandbox'}
                          onChange={() => setEnvironment('sandbox')}
                          className="sr-only"
                        />
                        <div className="flex items-center gap-2">
                          <span className="text-lg">🧪</span>
                          <div>
                            <p className="font-medium text-sm text-slate-200">Sandbox</p>
                            <p className="text-xs text-slate-500">For testing</p>
                          </div>
                        </div>
                      </label>
                      <label className={`flex-1 cursor-pointer p-3 rounded-lg border-2 transition-colors ${
                        environment === 'production' ? 'border-purple-500 bg-purple-500/10' : 'border-slate-700 hover:border-slate-600'
                      }`}>
                        <input
                          type="radio"
                          name="environment"
                          value="production"
                          checked={environment === 'production'}
                          onChange={() => setEnvironment('production')}
                          className="sr-only"
                        />
                        <div className="flex items-center gap-2">
                          <span className="text-lg">🚀</span>
                          <div>
                            <p className="font-medium text-sm text-slate-200">Production</p>
                            <p className="text-xs text-slate-500">Live environment</p>
                          </div>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Credential Fields */}
                  {configuring.credentialFields.map((field) => (
                    <div key={field.key}>
                      <label className="block text-sm font-medium text-slate-300 mb-1">
                        {field.label}
                        {field.required !== false && <span className="text-red-400 ml-1">*</span>}
                      </label>
                      <div className="relative">
                        <input
                          type={field.type === 'password' && !showCredentials[field.key] ? 'password' : 'text'}
                          className={`input pr-10 ${validationErrors[field.key] ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`}
                          value={credentials[field.key] || ''}
                          onChange={(e) => {
                            setCredentials({ ...credentials, [field.key]: e.target.value });
                            if (validationErrors[field.key]) {
                              setValidationErrors({ ...validationErrors, [field.key]: '' });
                            }
                          }}
                          placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
                        />
                        {field.type === 'password' && (
                          <button
                            type="button"
                            onClick={() => toggleShowCredential(field.key)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-300"
                          >
                            {showCredentials[field.key] ? '🙈' : '👁️'}
                          </button>
                        )}
                      </div>
                      {validationErrors[field.key] && (
                        <p className="text-xs text-red-400 mt-1">{validationErrors[field.key]}</p>
                      )}
                      {field.helpText && (
                        <p className="text-xs text-slate-500 mt-1">{field.helpText}</p>
                      )}
                    </div>
                  ))}

                  {/* Test Result in credentials step (when test fails) */}
                  {testResult && !testResult.success && (
                    <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/30">
                      <div className="flex items-start gap-2">
                        <span className="text-xl">❌</span>
                        <div>
                          <p className="font-medium text-red-400">{testResult.message}</p>
                          {testResult.validationErrors && testResult.validationErrors.length > 0 && (
                            <ul className="mt-2 text-sm text-red-300 list-disc list-inside">
                              {testResult.validationErrors.map((err, i) => (
                                <li key={i}>{err}</li>
                              ))}
                            </ul>
                          )}
                          {testResult.latencyMs && (
                            <p className="text-xs text-red-400 mt-1">Response time: {testResult.latencyMs}ms</p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Testing Step */}
              {configStep === 'testing' && (
                <div className="py-8 text-center">
                  <div className="animate-spin w-12 h-12 border-4 border-purple-500 border-t-transparent rounded-full mx-auto mb-4"></div>
                  <p className="text-lg font-medium text-slate-100">Testing your credentials...</p>
                  <p className="text-sm text-slate-400 mt-2">Connecting to {configuring.name} API</p>
                </div>
              )}

              {/* Success Step */}
              {configStep === 'success' && (
                <div className="py-8 text-center">
                  <div className="w-16 h-16 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-4 border border-green-500/30">
                    <span className="text-3xl">✅</span>
                  </div>
                  <p className="text-lg font-medium text-slate-100">Provider Configured!</p>
                  <p className="text-sm text-slate-400 mt-2">
                    {configuring.name} is now ready to use in your workflows.
                  </p>
                  {testResult?.latencyMs && (
                    <p className="text-xs text-slate-500 mt-2">Connection verified in {testResult.latencyMs}ms</p>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-700/50 bg-slate-800/50">
              {configStep === 'credentials' && (
                <div className="flex justify-between items-center">
                  <button
                    onClick={handleSaveOnly}
                    className="text-sm text-slate-400 hover:text-slate-300 transition-colors"
                    disabled={configureMutation.isPending}
                  >
                    Save without testing
                  </button>
                  <div className="flex gap-3">
                    <button
                      onClick={handleClose}
                      className="btn-secondary"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleTestAndSave}
                      className="btn-primary flex items-center gap-2"
                      disabled={testBeforeSaveMutation.isPending || configureMutation.isPending}
                    >
                      {(testBeforeSaveMutation.isPending || configureMutation.isPending) ? (
                        <>
                          <span className="animate-spin">⏳</span>
                          Testing...
                        </>
                      ) : (
                        <>
                          <span>🔒</span>
                          Test & Save Credentials
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {configStep === 'testing' && (
                <div className="flex justify-center">
                  <button
                    onClick={() => {
                      setConfigStep('credentials');
                      // Cancel would need actual mutation cancellation
                    }}
                    className="btn-secondary"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {configStep === 'success' && (
                <div className="flex justify-center">
                  <button
                    onClick={handleClose}
                    className="btn-primary"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Security Info Box */}
      <div className="glass-card mt-8 bg-gradient-to-br from-purple-500/10 to-slate-800/50 border-purple-500/30">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 bg-purple-500/20 rounded-lg flex items-center justify-center flex-shrink-0 border border-purple-500/30">
            <span className="text-xl">🔐</span>
          </div>
          <div>
            <h3 className="font-semibold text-purple-300">Enterprise-Grade Security</h3>
            <p className="text-sm text-slate-400 mt-2">
              Your credentials are protected with industry-leading encryption:
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <div className="flex items-start gap-2">
                <span className="text-green-400">✓</span>
                <div>
                  <p className="text-sm font-medium text-slate-200">AES-256-GCM Encryption</p>
                  <p className="text-xs text-slate-500">Bank-grade encryption at rest</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-green-400">✓</span>
                <div>
                  <p className="text-sm font-medium text-slate-200">HashiCorp Vault</p>
                  <p className="text-xs text-slate-500">Secrets stored in secure vault</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-green-400">✓</span>
                <div>
                  <p className="text-sm font-medium text-slate-200">Per-Tenant Isolation</p>
                  <p className="text-xs text-slate-500">Your keys are never shared</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-green-400">✓</span>
                <div>
                  <p className="text-sm font-medium text-slate-200">Runtime Decryption</p>
                  <p className="text-xs text-slate-500">Keys only decrypted when needed</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <ConfirmModal
        open={!!removeConfirm}
        title="Remove Provider Configuration"
        message={removeConfirm ? `Remove ${removeConfirm.name} configuration? You'll need to re-enter credentials later.` : ''}
        confirmLabel="Remove"
        variant="danger"
        onConfirm={() => {
          if (removeConfirm) removeMutation.mutate(removeConfirm.code);
          setRemoveConfirm(null);
        }}
        onCancel={() => setRemoveConfirm(null)}
      />
    </div>
  );
}
