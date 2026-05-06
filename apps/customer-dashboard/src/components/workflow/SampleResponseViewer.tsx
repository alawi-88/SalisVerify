'use client';

import { useState } from 'react';

// Inline SVG icons to avoid dependency on heroicons
const ChevronDownIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
  </svg>
);

const ChevronRightIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
  </svg>
);

const DocumentTextIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
  </svg>
);

const ClipboardDocumentIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
  </svg>
);

interface SampleResponseViewerProps {
  sampleResponse: Record<string, unknown> | null;
  providerName?: string;
  checkTypeName?: string;
  isLoading?: boolean;
  error?: string;
  onFieldClick?: (fieldPath: string, value: unknown) => void;
}

/**
 * Collapsible panel that shows the admin-configured sample response.
 * Allows users to explore available fields and their values.
 */
export function SampleResponseViewer({
  sampleResponse,
  providerName,
  checkTypeName,
  isLoading,
  error,
  onFieldClick,
}: SampleResponseViewerProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const handleCopyPath = (path: string) => {
    navigator.clipboard.writeText(path);
    setCopiedPath(path);
    setTimeout(() => setCopiedPath(null), 2000);
  };

  const handleFieldClick = (path: string, value: unknown) => {
    if (onFieldClick) {
      onFieldClick(path, value);
    }
  };

  if (isLoading) {
    return (
      <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-700">
        <div className="flex items-center gap-2 text-slate-400 text-sm">
          <div className="w-4 h-4 border-2 border-slate-500 border-t-transparent rounded-full animate-spin" />
          Loading sample response...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-3 bg-red-900/20 rounded-lg border border-red-700/50">
        <div className="text-sm text-red-400">
          ⚠️ {error}
        </div>
      </div>
    );
  }

  if (!sampleResponse) {
    return (
      <div className="p-3 bg-amber-900/20 rounded-lg border border-amber-700/50">
        <div className="text-sm text-amber-400">
          ℹ️ No sample response configured for this check type.
          <span className="block mt-1 text-xs text-amber-500">
            Ask your admin to configure a sample response for rule testing.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-700 bg-slate-800/30 overflow-hidden">
      {/* Header - Always Visible */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between p-3 hover:bg-slate-700/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          {isExpanded ? (
            <ChevronDownIcon className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronRightIcon className="w-4 h-4 text-slate-400" />
          )}
          <DocumentTextIcon className="w-4 h-4 text-blue-400" />
          <span className="text-sm font-medium text-slate-200">
            Sample Response
          </span>
          {providerName && (
            <span className="text-xs text-slate-500">
              ({providerName} / {checkTypeName})
            </span>
          )}
        </div>
        <span className="text-xs text-slate-500">
          {isExpanded ? 'Click to collapse' : 'Click to expand'}
        </span>
      </button>

      {/* Expanded Content */}
      {isExpanded && (
        <div className="border-t border-slate-700 p-3">
          <div className="mb-2 text-xs text-slate-400">
            💡 Click on any field to see its path for rule configuration
          </div>

          <div className="bg-slate-900/50 rounded border border-slate-700 p-3 max-h-80 overflow-auto">
            <JsonTree
              data={sampleResponse}
              path=""
              onFieldClick={handleFieldClick}
              onCopyPath={handleCopyPath}
              copiedPath={copiedPath}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================
// JSON Tree Renderer
// ============================================

interface JsonTreeProps {
  data: unknown;
  path: string;
  depth?: number;
  onFieldClick?: (path: string, value: unknown) => void;
  onCopyPath?: (path: string) => void;
  copiedPath?: string | null;
}

function JsonTree({
  data,
  path,
  depth = 0,
  onFieldClick,
  onCopyPath,
  copiedPath,
}: JsonTreeProps) {
  const [expanded, setExpanded] = useState(depth < 2); // Auto-expand first 2 levels

  if (data === null) {
    return <span className="text-slate-500 italic">null</span>;
  }

  if (data === undefined) {
    return <span className="text-slate-500 italic">undefined</span>;
  }

  if (typeof data === 'boolean') {
    return <span className="text-purple-400">{data.toString()}</span>;
  }

  if (typeof data === 'number') {
    return <span className="text-amber-400">{data}</span>;
  }

  if (typeof data === 'string') {
    return <span className="text-green-400">"{data}"</span>;
  }

  if (Array.isArray(data)) {
    if (data.length === 0) {
      return <span className="text-slate-500">[]</span>;
    }

    return (
      <div className="pl-4">
        <button
          onClick={() => setExpanded(!expanded)}
          className="text-slate-400 hover:text-slate-200"
        >
          {expanded ? '▼' : '▶'} [{data.length} items]
        </button>
        {expanded && (
          <div className="pl-4 border-l border-slate-700 ml-2">
            {data.map((item, index) => {
              const itemPath = path ? `${path}[${index}]` : `[${index}]`;
              return (
                <div key={index} className="py-0.5">
                  <span className="text-slate-500">{index}: </span>
                  <JsonTree
                    data={item}
                    path={itemPath}
                    depth={depth + 1}
                    onFieldClick={onFieldClick}
                    onCopyPath={onCopyPath}
                    copiedPath={copiedPath}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (typeof data === 'object') {
    const entries = Object.entries(data);
    if (entries.length === 0) {
      return <span className="text-slate-500">{'{}'}</span>;
    }

    return (
      <div>
        {depth > 0 && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-slate-400 hover:text-slate-200"
          >
            {expanded ? '▼' : '▶'} {'{...}'}
          </button>
        )}
        {(expanded || depth === 0) && (
          <div className={depth > 0 ? 'pl-4 border-l border-slate-700 ml-2' : ''}>
            {entries.map(([key, value]) => {
              const fieldPath = path ? `${path}.${key}` : key;
              const isPrimitive = typeof value !== 'object' || value === null;

              return (
                <div key={key} className="py-0.5 group">
                  <span
                    className={`${isPrimitive ? 'cursor-pointer hover:bg-slate-700/50 rounded px-1 -mx-1' : ''}`}
                    onClick={() => isPrimitive && onFieldClick?.(fieldPath, value)}
                  >
                    <span className="text-blue-300 font-medium">{key}</span>
                    <span className="text-slate-500">: </span>
                    <JsonTree
                      data={value}
                      path={fieldPath}
                      depth={depth + 1}
                      onFieldClick={onFieldClick}
                      onCopyPath={onCopyPath}
                      copiedPath={copiedPath}
                    />
                  </span>

                  {/* Copy path button - only for primitive values */}
                  {isPrimitive && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopyPath?.(fieldPath);
                      }}
                      className="ml-2 opacity-0 group-hover:opacity-100 transition-opacity"
                      title={`Copy path: ${fieldPath}`}
                    >
                      {copiedPath === fieldPath ? (
                        <span className="text-green-400 text-xs">✓ Copied!</span>
                      ) : (
                        <ClipboardDocumentIcon className="w-3.5 h-3.5 text-slate-500 hover:text-slate-300" />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return <span className="text-slate-500">{String(data)}</span>;
}

export default SampleResponseViewer;
