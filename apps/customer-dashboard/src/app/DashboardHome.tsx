'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import Link from 'next/link';

export default function DashboardHome() {
  const { data: workflows, isLoading: workflowsLoading } = useQuery({
    queryKey: ['workflows'],
    queryFn: () => api.workflows.list(),
  });

  const { data: apiKeys, isLoading: apiKeysLoading } = useQuery({
    queryKey: ['api-keys'],
    queryFn: () => api.apiKeys.list(),
  });

  const { data: providers, isLoading: providersLoading } = useQuery({
    queryKey: ['tenant-providers'],
    queryFn: () => api.providers.list(),
  });

  const activeWorkflows = workflows?.filter(w => w.status === 'active') || [];
  const activeApiKeys = apiKeys?.filter(k => !k.revokedAt) || [];
  const configuredProviders = providers?.filter(p => p.isConfigured) || [];

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-100">Dashboard</h1>
        <p className="text-slate-400 mt-2">
          Welcome to your verification orchestration platform
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-8">
        {/* Active Workflows */}
        <div className="glass-card p-6 group hover:border-purple-500/50 transition-all duration-300">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-slate-400">Active Workflows</p>
              {workflowsLoading ? (
                <div className="h-9 w-16 bg-slate-700 animate-pulse rounded mt-2"></div>
              ) : (
                <p className="text-2xl sm:text-3xl font-bold text-slate-100 mt-2">
                  {activeWorkflows.length}
                </p>
              )}
            </div>
            <div className="p-3 rounded-xl bg-purple-500/10 text-purple-400 group-hover:bg-purple-500/20 transition-colors">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
              </svg>
            </div>
          </div>
          <Link href="/workflows" className="text-purple-400 text-sm mt-4 inline-flex items-center gap-1 hover:text-purple-300 transition-colors group-hover:gap-2">
            Manage workflows
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>

        {/* Configured Providers */}
        <div className="glass-card p-6 group hover:border-green-500/50 transition-all duration-300">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-slate-400">Providers Ready</p>
              {providersLoading ? (
                <div className="h-9 w-16 bg-slate-700 animate-pulse rounded mt-2"></div>
              ) : (
                <p className="text-2xl sm:text-3xl font-bold text-slate-100 mt-2">
                  {configuredProviders.length}
                </p>
              )}
            </div>
            <div className="p-3 rounded-xl bg-green-500/10 text-green-400 group-hover:bg-green-500/20 transition-colors">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
          </div>
          <Link href="/providers" className="text-green-400 text-sm mt-4 inline-flex items-center gap-1 hover:text-green-300 transition-colors group-hover:gap-2">
            Configure providers
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>

        {/* API Keys */}
        <div className="glass-card p-6 group hover:border-blue-500/50 transition-all duration-300">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-slate-400">Active API Keys</p>
              {apiKeysLoading ? (
                <div className="h-9 w-16 bg-slate-700 animate-pulse rounded mt-2"></div>
              ) : (
                <p className="text-2xl sm:text-3xl font-bold text-slate-100 mt-2">
                  {activeApiKeys.length}
                </p>
              )}
            </div>
            <div className="p-3 rounded-xl bg-blue-500/10 text-blue-400 group-hover:bg-blue-500/20 transition-colors">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
              </svg>
            </div>
          </div>
          <Link href="/api-keys" className="text-blue-400 text-sm mt-4 inline-flex items-center gap-1 hover:text-blue-300 transition-colors group-hover:gap-2">
            Manage API keys
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>

        {/* Verifications */}
        <div className="glass-card p-6 group hover:border-amber-500/50 transition-all duration-300">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-slate-400">Total Verifications</p>
              <p className="text-2xl sm:text-3xl font-bold text-slate-100 mt-2">
                <span className="text-lg text-slate-400">View all</span>
              </p>
            </div>
            <div className="p-3 rounded-xl bg-amber-500/10 text-amber-400 group-hover:bg-amber-500/20 transition-colors">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
            </div>
          </div>
          <Link href="/verifications" className="text-amber-400 text-sm mt-4 inline-flex items-center gap-1 hover:text-amber-300 transition-colors group-hover:gap-2">
            View verification history
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Quick Start Guide */}
        <div className="lg:col-span-2 glass-card p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-slate-100">Getting Started</h2>
            <span className="px-3 py-1 text-xs font-medium rounded-full bg-purple-500/20 text-purple-400 border border-purple-500/30">
              Quick Start
            </span>
          </div>
          <div className="space-y-6">
            {/* Step 1 */}
            <div className="flex items-start group">
              <div className={`flex items-center justify-center w-10 h-10 rounded-xl mr-4 flex-shrink-0 transition-all duration-300 ${
                configuredProviders.length > 0
                  ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                  : 'bg-purple-500/20 text-purple-400 border border-purple-500/30 group-hover:shadow-glow-sm'
              }`}>
                {configuredProviders.length > 0 ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <span className="font-semibold">1</span>
                )}
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-slate-200 group-hover:text-white transition-colors">Configure Providers</h3>
                <p className="text-slate-400 text-sm mt-1">
                  Set up your BYOK credentials for credit bureaus, identity verification, and AML providers.
                </p>
                <Link href="/providers" className="inline-flex items-center gap-1 text-purple-400 text-sm mt-2 hover:text-purple-300 transition-colors">
                  {configuredProviders.length > 0 ? 'Manage providers' : 'Configure now'}
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              </div>
            </div>

            {/* Step 2 */}
            <div className="flex items-start group">
              <div className={`flex items-center justify-center w-10 h-10 rounded-xl mr-4 flex-shrink-0 transition-all duration-300 ${
                activeWorkflows.length > 0
                  ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                  : 'bg-slate-700/50 text-slate-400 border border-slate-600/50 group-hover:border-purple-500/30 group-hover:text-purple-400'
              }`}>
                {activeWorkflows.length > 0 ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <span className="font-semibold">2</span>
                )}
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-slate-200 group-hover:text-white transition-colors">Create a Workflow</h3>
                <p className="text-slate-400 text-sm mt-1">
                  Define verification steps with decision rules for your use cases (KYC, KYB, Loan Applications).
                </p>
                <Link href="/workflows/new" className="inline-flex items-center gap-1 text-purple-400 text-sm mt-2 hover:text-purple-300 transition-colors">
                  {activeWorkflows.length > 0 ? 'Create another' : 'Create workflow'}
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              </div>
            </div>

            {/* Step 3 */}
            <div className="flex items-start group">
              <div className={`flex items-center justify-center w-10 h-10 rounded-xl mr-4 flex-shrink-0 transition-all duration-300 ${
                activeWorkflows.length > 0
                  ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                  : 'bg-slate-700/50 text-slate-400 border border-slate-600/50 group-hover:border-purple-500/30 group-hover:text-purple-400'
              }`}>
                {activeWorkflows.length > 0 ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <span className="font-semibold">3</span>
                )}
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-slate-200 group-hover:text-white transition-colors">Test Your Workflow</h3>
                <p className="text-slate-400 text-sm mt-1">
                  Use the test panel in the workflow builder to validate your workflow logic with real API calls.
                </p>
                <Link href="/workflows" className="inline-flex items-center gap-1 text-purple-400 text-sm mt-2 hover:text-purple-300 transition-colors">
                  Open workflows
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              </div>
            </div>

            {/* Step 4 */}
            <div className="flex items-start group">
              <div className={`flex items-center justify-center w-10 h-10 rounded-xl mr-4 flex-shrink-0 transition-all duration-300 ${
                activeApiKeys.length > 0
                  ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                  : 'bg-slate-700/50 text-slate-400 border border-slate-600/50 group-hover:border-purple-500/30 group-hover:text-purple-400'
              }`}>
                {activeApiKeys.length > 0 ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <span className="font-semibold">4</span>
                )}
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-slate-200 group-hover:text-white transition-colors">Generate API Key</h3>
                <p className="text-slate-400 text-sm mt-1">
                  Create an API key to integrate Salis verification into your application.
                </p>
                <Link href="/api-keys" className="inline-flex items-center gap-1 text-purple-400 text-sm mt-2 hover:text-purple-300 transition-colors">
                  {activeApiKeys.length > 0 ? 'Manage keys' : 'Generate key'}
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Actions Panel */}
        <div className="space-y-6">
          <div className="glass-card p-6">
            <h2 className="text-lg font-semibold text-slate-100 mb-4">Quick Actions</h2>
            <div className="space-y-3">
              <Link
                href="/workflows/new"
                className="flex items-center gap-3 p-3 rounded-lg bg-slate-800/50 hover:bg-slate-700/50 border border-slate-700/50 hover:border-purple-500/30 transition-all group"
              >
                <div className="p-2 rounded-lg bg-purple-500/20 text-purple-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                </div>
                <div>
                  <p className="font-medium text-slate-200 group-hover:text-white">New Workflow</p>
                  <p className="text-xs text-slate-500">Create a verification flow</p>
                </div>
              </Link>

              <Link
                href="/api-keys"
                className="flex items-center gap-3 p-3 rounded-lg bg-slate-800/50 hover:bg-slate-700/50 border border-slate-700/50 hover:border-blue-500/30 transition-all group"
              >
                <div className="p-2 rounded-lg bg-blue-500/20 text-blue-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                  </svg>
                </div>
                <div>
                  <p className="font-medium text-slate-200 group-hover:text-white">API Keys</p>
                  <p className="text-xs text-slate-500">Manage integrations</p>
                </div>
              </Link>

              <Link
                href="/providers"
                className="flex items-center gap-3 p-3 rounded-lg bg-slate-800/50 hover:bg-slate-700/50 border border-slate-700/50 hover:border-amber-500/30 transition-all group"
              >
                <div className="p-2 rounded-lg bg-amber-500/20 text-amber-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14M5 12a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2M5 12a2 2 0 00-2 2v4a2 2 0 002 2h14a2 2 0 002-2v-4a2 2 0 00-2-2m-2-4h.01M17 16h.01" />
                  </svg>
                </div>
                <div>
                  <p className="font-medium text-slate-200 group-hover:text-white">Providers</p>
                  <p className="text-xs text-slate-500">Configure BYOK credentials</p>
                </div>
              </Link>

              <Link
                href="/verifications"
                className="flex items-center gap-3 p-3 rounded-lg bg-slate-800/50 hover:bg-slate-700/50 border border-slate-700/50 hover:border-green-500/30 transition-all group"
              >
                <div className="p-2 rounded-lg bg-green-500/20 text-green-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                  </svg>
                </div>
                <div>
                  <p className="font-medium text-slate-200 group-hover:text-white">Verifications</p>
                  <p className="text-xs text-slate-500">View history</p>
                </div>
              </Link>
            </div>
          </div>

          {/* Help Card */}
          <div className="glass-card p-6 bg-gradient-to-br from-purple-500/10 to-slate-800/50 border-purple-500/30">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-purple-500/20 text-purple-400">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="font-semibold text-purple-300">Need Help?</h3>
            </div>
            <p className="text-sm text-slate-400 mb-4">
              Check our documentation for detailed guides on workflow creation and API integration.
            </p>
            <a
              href="https://docs.salisverify.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm text-purple-400 hover:text-purple-300 transition-colors"
            >
              View Documentation
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
