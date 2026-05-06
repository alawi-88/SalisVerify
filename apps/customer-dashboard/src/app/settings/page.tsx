'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTenant } from '@/lib/tenant-context';
import { buildApiUrl } from '@/lib/api-url';
import { api, ApiKey, WebhookEndpoint, FormFlow, Workflow } from '@/lib/api';
import Link from 'next/link';

// ============================================================================
// Copy Button Component
// ============================================================================

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers
      const textArea = document.createElement('textarea');
      textArea.value = text;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <button
      onClick={handleCopy}
      className="ml-2 p-1.5 rounded-md text-slate-400 hover:text-purple-400 hover:bg-purple-500/10 transition-colors flex-shrink-0"
      title="Copy to clipboard"
    >
      {copied ? (
        <svg className="w-4 h-4 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
        </svg>
      ) : (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
        </svg>
      )}
    </button>
  );
}

// ============================================================================
// Config Row Component
// ============================================================================

function ConfigRow({ label, value, description, mono = true }: {
  label: string;
  value: string;
  description?: string;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 py-3 border-b border-slate-700/30 last:border-0">
      <div className="sm:w-40 flex-shrink-0">
        <span className="text-sm font-medium text-slate-300">{label}</span>
        {description && (
          <p className="text-xs text-slate-500 mt-0.5">{description}</p>
        )}
      </div>
      <div className="flex-1 flex items-center gap-1 min-w-0">
        <code className={`flex-1 text-sm px-3 py-1.5 rounded bg-slate-800/60 border border-slate-700/50 truncate ${mono ? 'font-mono text-purple-400' : 'text-slate-300'}`}>
          {value}
        </code>
        <CopyButton text={value} />
      </div>
    </div>
  );
}

// ============================================================================
// Code Snippet Component
// ============================================================================

function CodeSnippet({ tenantId, apiBaseUrl, workflowSlug }: { tenantId: string; apiBaseUrl: string; workflowSlug?: string }) {
  const [activeTab, setActiveTab] = useState<'curl' | 'javascript' | 'python'>('curl');
  const [copied, setCopied] = useState(false);

  const slug = workflowSlug || 'YOUR_WORKFLOW_SLUG';

  const snippets = {
    curl: `curl -X POST ${apiBaseUrl}/workflows/${slug}/verify \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "x-tenant-id: ${tenantId}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "subject": {
      "crNumber": "7010000001",
      "nationalId": "1000000001"
    }
  }'`,
    javascript: `const response = await fetch(
  '${apiBaseUrl}/workflows/${slug}/verify',
  {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer YOUR_API_KEY',
      'x-tenant-id': '${tenantId}',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      subject: {
        crNumber: '7010000001',
        nationalId: '1000000001',
      },
    }),
  }
);

const result = await response.json();
console.log(result.data.decision); // 'approved' | 'denied' | 'review'`,
    python: `import requests

response = requests.post(
    '${apiBaseUrl}/workflows/${slug}/verify',
    headers={
        'Authorization': 'Bearer YOUR_API_KEY',
        'x-tenant-id': '${tenantId}',
        'Content-Type': 'application/json',
    },
    json={
        'subject': {
            'crNumber': '7010000001',
            'nationalId': '1000000001',
        }
    }
)

result = response.json()
print(result['data']['decision'])  # 'approved' | 'denied' | 'review'`,
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(snippets[activeTab]);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div className="flex gap-1 bg-slate-800/50 p-0.5 rounded-lg">
          {(['curl', 'javascript', 'python'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeTab === tab
                  ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab === 'curl' ? 'cURL' : tab === 'javascript' ? 'JavaScript' : 'Python'}
            </button>
          ))}
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-400 hover:text-purple-400 transition-colors"
        >
          {copied ? (
            <>
              <svg className="w-3.5 h-3.5 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Copied
            </>
          ) : (
            <>
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="bg-slate-800/60 border border-slate-700/50 rounded-lg px-4 py-3 text-sm text-slate-300 overflow-x-auto font-mono leading-relaxed">
        {snippets[activeTab]}
      </pre>
    </div>
  );
}

// ============================================================================
// Settings Page
// ============================================================================

export default function SettingsPage() {
  const { tenantId, tenantSlug, tenantName } = useTenant();

  // Derive URLs
  const dashboardUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const apiBaseUrl = buildApiUrl('v1').replace(/\/$/, '');

  // Fetch API keys, webhooks, form flows for summary
  const { data: apiKeys } = useQuery({
    queryKey: ['api-keys'],
    queryFn: () => api.apiKeys.list(),
  });

  const { data: webhooks } = useQuery({
    queryKey: ['webhooks'],
    queryFn: () => api.webhooks.list(),
  });

  const { data: formFlows } = useQuery({
    queryKey: ['form-flows'],
    queryFn: () => api.formFlows.list(),
  });

  const { data: workflows } = useQuery({
    queryKey: ['workflows'],
    queryFn: () => api.workflows.list(),
  });

  const activeApiKeys = apiKeys?.filter((k: ApiKey) => !k.revokedAt) || [];
  const activeWebhooks = webhooks?.filter((w: WebhookEndpoint) => w.isActive) || [];
  const publishedFlows = formFlows?.filter((f: FormFlow) => f.isPublished) || [];
  const allWorkflows = workflows || [];
  const activeWorkflows = allWorkflows.filter((w: Workflow) => w.status === 'active');
  const firstActiveSlug = activeWorkflows[0]?.endpointSlug;

  return (
    <div className="max-w-4xl">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-100">Settings</h1>
        <p className="text-slate-400 mt-1">
          Configuration values for integrating with the Salis API
        </p>
      </div>

      {/* Section 1: Platform Configuration */}
      <div className="glass-card mb-6">
        <div className="flex items-center gap-2 mb-4">
          <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <h2 className="text-lg font-semibold text-slate-100">Platform Configuration</h2>
        </div>

        <ConfigRow
          label="Tenant ID"
          value={tenantId}
          description="Required in x-tenant-id header"
        />
        {tenantSlug && (
          <ConfigRow
            label="Organization"
            value={tenantName || tenantSlug}
            description={`Slug: ${tenantSlug}`}
            mono={false}
          />
        )}
        <ConfigRow
          label="API Base URL"
          value={apiBaseUrl}
        />
      </div>

      {/* Section 2: API Credentials Summary */}
      <div className="glass-card mb-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
            </svg>
            <h2 className="text-lg font-semibold text-slate-100">API Credentials</h2>
          </div>
          <Link href="/api-keys" className="text-sm text-purple-400 hover:text-purple-300 transition-colors">
            Manage Keys &rarr;
          </Link>
        </div>

        {activeApiKeys.length === 0 ? (
          <div className="text-center py-6">
            <p className="text-slate-500 text-sm mb-3">No active API keys</p>
            <Link href="/api-keys" className="btn-primary text-sm">
              Create API Key
            </Link>
          </div>
        ) : (
          <div className="space-y-2">
            {activeApiKeys.slice(0, 3).map((key: ApiKey) => (
              <div key={key.id} className="flex items-center justify-between py-2 border-b border-slate-700/30 last:border-0">
                <div className="flex items-center gap-3">
                  <code className="text-sm text-slate-400 bg-slate-800/50 px-2 py-1 rounded font-mono">
                    {key.keyPrefix}...
                  </code>
                  <span className="text-sm text-slate-400">{key.name}</span>
                </div>
                <span className={`px-2 py-0.5 text-xs font-medium rounded ${
                  key.environment === 'production'
                    ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                    : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                }`}>
                  {key.environment}
                </span>
              </div>
            ))}
            {activeApiKeys.length > 3 && (
              <p className="text-xs text-slate-500 pt-1">
                +{activeApiKeys.length - 3} more keys
              </p>
            )}
          </div>
        )}

        {/* Auth header reference */}
        <div className="mt-4 pt-3 border-t border-slate-700/30">
          <p className="text-xs text-slate-500 mb-1">Authentication header format:</p>
          <code className="text-xs font-mono text-slate-400 bg-slate-800/50 px-2 py-1 rounded">
            Authorization: Bearer sk_live_xxxxxxxxxxxxxxxx
          </code>
        </div>
      </div>

      {/* Section 3: Workflows (API Endpoints) */}
      <div className="glass-card mb-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
            </svg>
            <h2 className="text-lg font-semibold text-slate-100">Workflows (API Endpoints)</h2>
          </div>
          <Link href="/workflows" className="text-sm text-purple-400 hover:text-purple-300 transition-colors">
            Manage Workflows &rarr;
          </Link>
        </div>

        {allWorkflows.length === 0 ? (
          <div className="text-center py-6">
            <p className="text-slate-500 text-sm mb-3">No workflows configured</p>
            <Link href="/workflows" className="btn-primary text-sm">
              Create Workflow
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {allWorkflows.map((workflow: Workflow) => {
              const verifyUrl = `${apiBaseUrl}/workflows/${workflow.endpointSlug || workflow.id}/verify`;
              const stepCount = workflow.definition?.steps?.length || 0;
              return (
                <div key={workflow.id} className="py-3 border-b border-slate-700/30 last:border-0">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-200">{workflow.name}</span>
                      <span className={`px-2 py-0.5 text-xs font-medium rounded border ${
                        workflow.status === 'active'
                          ? 'bg-green-500/20 text-green-400 border-green-500/30'
                          : workflow.status === 'draft'
                          ? 'bg-blue-500/20 text-blue-400 border-blue-500/30'
                          : 'bg-slate-500/20 text-slate-400 border-slate-500/30'
                      }`}>
                        {workflow.status}
                      </span>
                      {workflow.isDefault && (
                        <span className="px-2 py-0.5 text-xs font-medium rounded bg-purple-500/20 text-purple-400 border border-purple-500/30">
                          default
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-slate-500">{stepCount} step{stepCount !== 1 ? 's' : ''}</span>
                  </div>
                  {/* Endpoint slug */}
                  <div className="flex items-center gap-1 mb-1.5">
                    <span className="text-xs text-slate-500 w-16 flex-shrink-0">Slug:</span>
                    <code className="text-xs font-mono text-purple-400 bg-slate-800/60 px-2 py-1 rounded border border-slate-700/50">
                      {workflow.endpointSlug || workflow.id}
                    </code>
                    <CopyButton text={workflow.endpointSlug || workflow.id} />
                  </div>
                  {/* Full API URL */}
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-slate-500 w-16 flex-shrink-0">URL:</span>
                    <code className="text-xs font-mono text-slate-400 bg-slate-800/60 px-2 py-1 rounded border border-slate-700/50 truncate">
                      POST {verifyUrl}
                    </code>
                    <CopyButton text={verifyUrl} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 4: Webhooks Summary */}
      <div className="glass-card mb-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
            </svg>
            <h2 className="text-lg font-semibold text-slate-100">Webhooks</h2>
          </div>
          <Link href="/webhooks" className="text-sm text-purple-400 hover:text-purple-300 transition-colors">
            Manage Webhooks &rarr;
          </Link>
        </div>

        {activeWebhooks.length === 0 ? (
          <div className="text-center py-6">
            <p className="text-slate-500 text-sm mb-3">No active webhooks</p>
            <Link href="/webhooks" className="btn-primary text-sm">
              Create Webhook
            </Link>
          </div>
        ) : (
          <div className="space-y-2">
            {activeWebhooks.map((webhook: WebhookEndpoint) => (
              <div key={webhook.id} className="flex items-center justify-between py-2 border-b border-slate-700/30 last:border-0">
                <div className="min-w-0 flex-1">
                  <code className="text-sm text-slate-300 font-mono truncate block">
                    {webhook.url}
                  </code>
                  <div className="flex gap-1.5 mt-1 flex-wrap">
                    {webhook.events.map((event) => (
                      <span key={event} className="px-1.5 py-0.5 text-[10px] bg-slate-800/50 text-slate-500 rounded">
                        {event.replace('verification.', '')}
                      </span>
                    ))}
                  </div>
                </div>
                <span className="px-2 py-0.5 text-xs font-medium bg-green-500/20 text-green-400 rounded border border-green-500/30 ml-3 flex-shrink-0">
                  Active
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-slate-700/30">
          <p className="text-xs text-slate-500">
            Webhook signatures use HMAC-SHA256. Verify using the <code className="text-slate-400">X-Salis-Signature</code> header.
          </p>
        </div>
      </div>

      {/* Section 4: Form Flow Public URLs */}
      {publishedFlows.length > 0 && (
        <div className="glass-card mb-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <h2 className="text-lg font-semibold text-slate-100">Form Flows (Public URLs)</h2>
            </div>
            <Link href="/forms" className="text-sm text-purple-400 hover:text-purple-300 transition-colors">
              Manage Forms &rarr;
            </Link>
          </div>

          <div className="space-y-2">
            {publishedFlows.map((flow: FormFlow) => {
              const publicUrl = `${dashboardUrl}/f/${flow.slug}`;
              return (
                <div key={flow.id} className="flex items-center justify-between py-2 border-b border-slate-700/30 last:border-0">
                  <div className="min-w-0 flex-1">
                    <span className="text-sm text-slate-200 font-medium">{flow.name}</span>
                    <div className="flex items-center gap-1 mt-1">
                      <code className="text-xs text-purple-400 font-mono truncate">
                        {publicUrl}
                      </code>
                      <CopyButton text={publicUrl} />
                    </div>
                  </div>
                  <span className="px-2 py-0.5 text-xs font-medium bg-green-500/20 text-green-400 rounded border border-green-500/30 ml-3 flex-shrink-0">
                    Published
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Section 5: Quick Start Code Snippet */}
      <div className="glass-card mb-6">
        <div className="flex items-center gap-2 mb-4">
          <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
          </svg>
          <h2 className="text-lg font-semibold text-slate-100">Quick Start</h2>
        </div>
        <p className="text-sm text-slate-400 mb-4">
          Execute a verification by calling the API with your tenant ID and API key.
          {firstActiveSlug ? (
            <> Replace <code className="text-purple-400">YOUR_API_KEY</code> with your actual key.</>
          ) : (
            <> Replace <code className="text-purple-400">YOUR_API_KEY</code> and <code className="text-purple-400">YOUR_WORKFLOW_SLUG</code> with your actual values.</>
          )}
        </p>
        <CodeSnippet tenantId={tenantId} apiBaseUrl={apiBaseUrl} workflowSlug={firstActiveSlug} />
      </div>

      {/* Section 6: Required Headers Reference */}
      <div className="glass-card">
        <div className="flex items-center gap-2 mb-4">
          <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
          </svg>
          <h2 className="text-lg font-semibold text-slate-100">Required Headers</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-700/50">
                <th className="pb-2 font-medium">Header</th>
                <th className="pb-2 font-medium">Value</th>
                <th className="pb-2 font-medium">Required</th>
              </tr>
            </thead>
            <tbody className="text-slate-300">
              <tr className="border-b border-slate-700/30">
                <td className="py-2.5"><code className="text-purple-400 font-mono text-xs">Authorization</code></td>
                <td className="py-2.5 text-xs">Bearer YOUR_API_KEY</td>
                <td className="py-2.5"><span className="text-green-400 text-xs">Yes</span></td>
              </tr>
              <tr className="border-b border-slate-700/30">
                <td className="py-2.5"><code className="text-purple-400 font-mono text-xs">x-tenant-id</code></td>
                <td className="py-2.5 font-mono text-xs">{tenantId}</td>
                <td className="py-2.5"><span className="text-green-400 text-xs">Yes</span></td>
              </tr>
              <tr className="border-b border-slate-700/30">
                <td className="py-2.5"><code className="text-purple-400 font-mono text-xs">Content-Type</code></td>
                <td className="py-2.5 text-xs">application/json</td>
                <td className="py-2.5"><span className="text-green-400 text-xs">Yes</span></td>
              </tr>
              <tr>
                <td className="py-2.5"><code className="text-purple-400 font-mono text-xs">x-correlation-id</code></td>
                <td className="py-2.5 text-xs">Your request tracking ID</td>
                <td className="py-2.5"><span className="text-slate-500 text-xs">Optional</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
