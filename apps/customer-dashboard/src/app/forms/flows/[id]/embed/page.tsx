'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api, FormFlow } from '@/lib/api';
import { Spinner, StatusBadge } from '@/components/ui';

type EmbedType = 'link' | 'iframe' | 'sdk';

/**
 * Form Flow Embed Code Generator
 *
 * Provides different ways to embed a form flow:
 * 1. Direct Link - Simple URL to share
 * 2. iframe - Embed in any website
 * 3. SDK - JavaScript SDK for modal overlays (coming soon)
 */
export default function FormFlowEmbedPage() {
  const params = useParams();
  const formFlowId = params.id as string;
  const [activeTab, setActiveTab] = useState<EmbedType>('link');
  const [copied, setCopied] = useState(false);
  const [iframeWidth, setIframeWidth] = useState('100%');
  const [iframeHeight, setIframeHeight] = useState('600');

  // Fetch form flow
  const {
    data: formFlow,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['form-flow', formFlowId],
    queryFn: () => api.formFlows.get(formFlowId),
  });

  // Get base URL
  const getBaseUrl = () => {
    if (typeof window !== 'undefined') {
      return window.location.origin;
    }
    return 'https://your-domain.com';
  };

  // Generate embed code based on type
  const getEmbedCode = (type: EmbedType): string => {
    if (!formFlow) return '';

    const baseUrl = getBaseUrl();
    const formUrl = `${baseUrl}/f/${formFlow.slug}`;

    switch (type) {
      case 'link':
        return formUrl;
      case 'iframe':
        return `<iframe
  src="${formUrl}"
  width="${iframeWidth}"
  height="${iframeHeight}px"
  frameborder="0"
  allow="clipboard-write"
  style="border: none; border-radius: 8px;"
  title="${formFlow.name}"
></iframe>`;
      case 'sdk':
        return `<!-- Salis Apply SDK -->
<script src="${baseUrl}/sdk/salis-apply.js"></script>
<script>
  const apply = new SalisApply({
    slug: '${formFlow.slug}',
    theme: 'dark',
    onComplete: function(result) {
      console.log('Verification result:', result);
      // result.decision: 'verified' | 'denied' | 'review'
    },
    onError: function(error) {
      console.error('Error:', error);
    }
  });

  // Open the form modal
  document.getElementById('verify-btn').addEventListener('click', function() {
    apply.open();
  });
</script>

<button id="verify-btn">Start Verification</button>`;
      default:
        return '';
    }
  };

  // Copy to clipboard
  const copyToClipboard = async () => {
    const code = getEmbedCode(activeTab);
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error || !formFlow) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Link href="/forms" className="hover:text-purple-400 transition-colors">
            Forms
          </Link>
          <span>/</span>
          <span>Embed</span>
        </div>
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-6 text-center">
          <p className="text-red-400">
            {error
              ? `Failed to load form flow: ${(error as Error).message}`
              : 'Form flow not found'}
          </p>
          <Link href="/forms" className="btn-secondary mt-4 inline-block">
            Back to Forms
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-slate-400">
        <Link href="/forms" className="hover:text-purple-400 transition-colors">
          Forms
        </Link>
        <span>/</span>
        <Link
          href={`/forms/flows/${formFlowId}`}
          className="hover:text-purple-400 transition-colors"
        >
          {formFlow.name}
        </Link>
        <span>/</span>
        <span className="text-slate-200">Embed</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Embed Form Flow</h1>
          <p className="text-slate-400 mt-1">
            Get the code to embed "{formFlow.name}" on your website.
          </p>
        </div>
        <StatusBadge status={formFlow.isPublished ? 'success' : 'warning'}>
          {formFlow.isPublished ? 'Published' : 'Draft'}
        </StatusBadge>
      </div>

      {/* Warning if not published */}
      {!formFlow.isPublished && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 flex items-start gap-3">
          <svg
            className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
          <div>
            <p className="text-amber-400 font-medium">Form flow is not published</p>
            <p className="text-amber-300/70 text-sm mt-0.5">
              The embedded form will not be accessible until you publish the form flow.{' '}
              <Link
                href={`/forms/flows/${formFlowId}`}
                className="text-amber-400 hover:underline"
              >
                Go to editor to publish
              </Link>
            </p>
          </div>
        </div>
      )}

      {/* Embed Options */}
      <div className="glass-card">
        {/* Tabs */}
        <div className="border-b border-slate-700/50">
          <div className="flex">
            <button
              onClick={() => setActiveTab('link')}
              className={`px-6 py-3 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === 'link'
                  ? 'text-purple-400 border-purple-500'
                  : 'text-slate-400 border-transparent hover:text-slate-300'
              }`}
            >
              Direct Link
            </button>
            <button
              onClick={() => setActiveTab('iframe')}
              className={`px-6 py-3 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === 'iframe'
                  ? 'text-purple-400 border-purple-500'
                  : 'text-slate-400 border-transparent hover:text-slate-300'
              }`}
            >
              iframe Embed
            </button>
            <button
              onClick={() => setActiveTab('sdk')}
              className={`px-6 py-3 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === 'sdk'
                  ? 'text-purple-400 border-purple-500'
                  : 'text-slate-400 border-transparent hover:text-slate-300'
              }`}
            >
              JavaScript SDK
              <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400">
                Soon
              </span>
            </button>
          </div>
        </div>

        <div className="p-6">
          {/* Link Tab */}
          {activeTab === 'link' && (
            <div className="space-y-4">
              <p className="text-slate-400 text-sm">
                Share this link directly with users. They can open it in their browser to
                complete the verification form.
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={getEmbedCode('link')}
                  className="flex-1 bg-slate-800/50 border border-slate-700/50 rounded-lg px-4 py-2.5 text-slate-100 font-mono text-sm"
                />
                <button
                  onClick={copyToClipboard}
                  className={`px-4 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    copied
                      ? 'bg-green-500/20 text-green-400'
                      : 'bg-purple-500/20 text-purple-400 hover:bg-purple-500/30'
                  }`}
                >
                  {copied ? 'Copied!' : 'Copy'}
                </button>
              </div>
              {formFlow.isPublished && (
                <a
                  href={`/f/${formFlow.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-sm text-purple-400 hover:text-purple-300 transition-colors"
                >
                  Open in new tab
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                    />
                  </svg>
                </a>
              )}
            </div>
          )}

          {/* iframe Tab */}
          {activeTab === 'iframe' && (
            <div className="space-y-4">
              <p className="text-slate-400 text-sm">
                Embed the form directly on your website using an iframe. Customize the
                dimensions below.
              </p>

              {/* Size Controls */}
              <div className="flex gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">
                    Width
                  </label>
                  <input
                    type="text"
                    value={iframeWidth}
                    onChange={(e) => setIframeWidth(e.target.value)}
                    placeholder="100% or 500px"
                    className="w-32 bg-slate-800/50 border border-slate-700/50 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">
                    Height (px)
                  </label>
                  <input
                    type="number"
                    value={iframeHeight}
                    onChange={(e) => setIframeHeight(e.target.value)}
                    placeholder="600"
                    className="w-32 bg-slate-800/50 border border-slate-700/50 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  />
                </div>
              </div>

              {/* Code Block */}
              <div className="relative">
                <pre className="bg-slate-900/50 border border-slate-700/50 rounded-lg p-4 overflow-x-auto text-sm text-slate-300 font-mono">
                  {getEmbedCode('iframe')}
                </pre>
                <button
                  onClick={copyToClipboard}
                  className={`absolute top-2 right-2 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                    copied
                      ? 'bg-green-500/20 text-green-400'
                      : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                  }`}
                >
                  {copied ? 'Copied!' : 'Copy'}
                </button>
              </div>

              {/* Preview */}
              {formFlow.isPublished && (
                <div>
                  <p className="text-xs font-medium text-slate-400 mb-2">Preview</p>
                  <div className="border border-slate-700/50 rounded-lg overflow-hidden bg-slate-900/30 p-4">
                    <iframe
                      src={`/f/${formFlow.slug}`}
                      width={iframeWidth}
                      height={`${iframeHeight}px`}
                      style={{ border: 'none', borderRadius: '8px', maxWidth: '100%' }}
                      title={formFlow.name}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SDK Tab */}
          {activeTab === 'sdk' && (
            <div className="space-y-4">
              <div className="bg-purple-500/10 border border-purple-500/30 rounded-lg p-4">
                <p className="text-purple-400 text-sm">
                  The JavaScript SDK is coming soon. It will allow you to embed forms as
                  modal overlays with callback support.
                </p>
              </div>

              <p className="text-slate-400 text-sm">
                The SDK will let you open the form in a modal overlay, keeping users on
                your page while they complete the verification.
              </p>

              {/* Example Code */}
              <div className="relative">
                <pre className="bg-slate-900/50 border border-slate-700/50 rounded-lg p-4 overflow-x-auto text-sm text-slate-300 font-mono opacity-60">
                  {getEmbedCode('sdk')}
                </pre>
                <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50 rounded-lg">
                  <span className="text-sm text-slate-400 bg-slate-800 px-3 py-1.5 rounded-lg">
                    Coming Soon
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Help Section */}
      <div className="glass-card bg-slate-800/30 border-slate-700/30 p-6">
        <h3 className="text-lg font-semibold text-slate-100 mb-3">Embedding Tips</h3>
        <div className="grid md:grid-cols-3 gap-4 text-sm">
          <div>
            <p className="font-medium text-slate-200 mb-1">Direct Link</p>
            <p className="text-slate-400">
              Best for email campaigns, SMS, or when you want users to focus solely on
              the form.
            </p>
          </div>
          <div>
            <p className="font-medium text-slate-200 mb-1">iframe Embed</p>
            <p className="text-slate-400">
              Embed the form inline on your website. Works with any website builder or
              CMS.
            </p>
          </div>
          <div>
            <p className="font-medium text-slate-200 mb-1">JavaScript SDK</p>
            <p className="text-slate-400">
              Open the form as a modal overlay. Best for single-page apps and custom
              integrations.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
