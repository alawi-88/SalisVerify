'use client';

import { useState } from 'react';
import { ParsedDocument, ExtractedProviderConfig, ExtractedEndpoint } from '@/lib/api';

interface ExtractionPreviewProps {
  result: ParsedDocument;
  onApply: (config: ExtractedProviderConfig) => void;
  onCancel: () => void;
  isApplying?: boolean;
}

export function ExtractionPreview({ result, onApply, onCancel, isApplying = false }: ExtractionPreviewProps) {
  const [selectedEndpoints, setSelectedEndpoints] = useState<Set<string>>(
    new Set(result.extractedConfig?.endpoints.map((e) => e.name) || [])
  );

  const config = result.extractedConfig;

  const toggleEndpoint = (name: string) => {
    const newSelected = new Set(selectedEndpoints);
    if (newSelected.has(name)) {
      newSelected.delete(name);
    } else {
      newSelected.add(name);
    }
    setSelectedEndpoints(newSelected);
  };

  const handleApply = () => {
    if (!config) return;

    const filteredConfig: ExtractedProviderConfig = {
      ...config,
      endpoints: config.endpoints.filter((e) => selectedEndpoints.has(e.name)),
    };
    onApply(filteredConfig);
  };

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 0.8) return 'bg-green-500/20 text-green-400 border border-green-500/30';
    if (confidence >= 0.5) return 'bg-amber-500/20 text-amber-400 border border-amber-500/30';
    return 'bg-red-500/20 text-red-400 border border-red-500/30';
  };

  const getConfidenceLabel = (confidence: number) => {
    if (confidence >= 0.8) return 'High';
    if (confidence >= 0.5) return 'Medium';
    return 'Low';
  };

  return (
    <div className="space-y-6">
      {/* Header with confidence */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:justify-between">
        <div>
          <h3 className="text-lg font-semibold text-white">Extraction Results</h3>
          <p className="text-sm text-slate-400">Review and customize the extracted configuration</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-slate-400">Confidence:</span>
          <span className={`px-2 py-1 rounded-full text-xs font-medium ${getConfidenceColor(result.confidence)}`}>
            {getConfidenceLabel(result.confidence)} ({Math.round(result.confidence * 100)}%)
          </span>
        </div>
      </div>

      {/* Processing Steps */}
      {result.processingSteps.length > 0 && (
        <div className="bg-slate-700/30 border border-slate-600/30 rounded-lg p-3">
          <h4 className="text-xs font-medium text-slate-400 uppercase mb-2">Processing Steps</h4>
          <div className="space-y-1">
            {result.processingSteps.map((step, i) => (
              <div key={i} className="flex items-center gap-2 text-sm text-slate-300">
                <svg className="w-4 h-4 text-green-400" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                </svg>
                <span>{step}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Warnings */}
      {result.warnings.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4">
          <h4 className="text-sm font-medium text-amber-300 mb-2">Warnings</h4>
          <ul className="text-sm text-amber-400 space-y-1">
            {result.warnings.map((warning, i) => (
              <li key={i} className="flex items-start gap-2">
                <svg className="w-4 h-4 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
                {warning}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Errors */}
      {result.errors.length > 0 && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
          <h4 className="text-sm font-medium text-red-300 mb-2">Errors</h4>
          <ul className="text-sm text-red-400 space-y-1">
            {result.errors.map((error, i) => (
              <li key={i}>{error}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Extracted Config */}
      {config && (
        <div className="space-y-6">
          {/* Provider Info */}
          <div className="bg-slate-700/30 border border-slate-600/30 rounded-lg p-4">
            <h4 className="text-sm font-medium text-white mb-3">Provider Information</h4>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-slate-500 uppercase">Name</label>
                <p className="font-medium text-white">{config.providerName || 'Not detected'}</p>
              </div>
              <div>
                <label className="text-xs text-slate-500 uppercase">Base URL</label>
                <p className="font-mono text-sm text-slate-300">{config.baseUrl || 'Not detected'}</p>
              </div>
              <div>
                <label className="text-xs text-slate-500 uppercase">Auth Type</label>
                <p className="font-medium text-white">{config.authType || 'Not detected'}</p>
              </div>
              <div>
                <label className="text-xs text-slate-500 uppercase">Auth Location</label>
                <p className="font-medium text-white">{config.authLocation || 'Not detected'}</p>
              </div>
              {config.authKeyName && (
                <div>
                  <label className="text-xs text-slate-500 uppercase">Auth Key Name</label>
                  <p className="font-mono text-sm text-slate-300">{config.authKeyName}</p>
                </div>
              )}
            </div>
          </div>

          {/* Credential Fields */}
          {config.credentialFields && config.credentialFields.length > 0 && (
            <div className="bg-slate-700/30 border border-slate-600/30 rounded-lg p-4">
              <h4 className="text-sm font-medium text-white mb-3">Required Credentials</h4>
              <div className="space-y-2">
                {config.credentialFields.map((field) => (
                  <div key={field.key} className="flex items-center gap-3 p-2 bg-slate-800/50 rounded border border-slate-600/30">
                    <span className="font-mono text-sm text-slate-300">{field.key}</span>
                    <span className="text-sm text-slate-400">{field.label}</span>
                    {field.required && (
                      <span className="px-1.5 py-0.5 bg-red-500/20 text-red-400 text-xs rounded border border-red-500/30">Required</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Endpoints */}
          <div className="bg-slate-700/30 border border-slate-600/30 rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-medium text-white">
                Endpoints ({selectedEndpoints.size} of {config.endpoints.length} selected)
              </h4>
              <div className="flex gap-2">
                <button
                  onClick={() => setSelectedEndpoints(new Set(config.endpoints.map((e) => e.name)))}
                  className="text-xs text-purple-400 hover:text-purple-300 transition-colors"
                >
                  Select All
                </button>
                <button
                  onClick={() => setSelectedEndpoints(new Set())}
                  className="text-xs text-slate-400 hover:text-slate-300 transition-colors"
                >
                  Deselect All
                </button>
              </div>
            </div>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {config.endpoints.map((endpoint) => (
                <EndpointRow
                  key={endpoint.name}
                  endpoint={endpoint}
                  isSelected={selectedEndpoints.has(endpoint.name)}
                  onToggle={() => toggleEndpoint(endpoint.name)}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-700/50">
        <button
          onClick={onCancel}
          disabled={isApplying}
          className="px-4 py-2 text-sm text-slate-300 hover:text-white transition-colors disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          onClick={handleApply}
          disabled={!config || selectedEndpoints.size === 0 || isApplying}
          className="px-4 py-2 bg-purple-600 text-white text-sm font-medium rounded-lg hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
        >
          {isApplying ? (
            <>
              <div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
              Creating Check Types...
            </>
          ) : (
            'Apply Configuration'
          )}
        </button>
      </div>
    </div>
  );
}

// Endpoint row component
function EndpointRow({
  endpoint,
  isSelected,
  onToggle,
}: {
  endpoint: ExtractedEndpoint;
  isSelected: boolean;
  onToggle: () => void;
}) {
  const [isExpanded, setIsExpanded] = useState(false);

  const getMethodColor = (method: string) => {
    switch (method) {
      case 'GET':
        return 'bg-green-500/20 text-green-400 border border-green-500/30';
      case 'POST':
        return 'bg-blue-500/20 text-blue-400 border border-blue-500/30';
      case 'PUT':
        return 'bg-amber-500/20 text-amber-400 border border-amber-500/30';
      case 'PATCH':
        return 'bg-orange-500/20 text-orange-400 border border-orange-500/30';
      case 'DELETE':
        return 'bg-red-500/20 text-red-400 border border-red-500/30';
      default:
        return 'bg-slate-500/20 text-slate-400 border border-slate-500/30';
    }
  };

  return (
    <div className={`border rounded-lg transition-colors ${isSelected ? 'border-purple-500/50 bg-purple-500/10' : 'border-slate-600/50 bg-slate-800/30'}`}>
      <div className="flex items-center p-3">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={onToggle}
          className="h-4 w-4 text-purple-600 bg-slate-700 border-slate-600 rounded focus:ring-purple-500 focus:ring-offset-slate-800"
        />
        <div className="ml-3 flex-1">
          <div className="flex items-center gap-2">
            <span className={`px-2 py-0.5 text-xs font-mono font-medium rounded ${getMethodColor(endpoint.method)}`}>
              {endpoint.method}
            </span>
            <span className="font-mono text-sm text-slate-300">{endpoint.path}</span>
          </div>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-sm text-slate-400">{endpoint.name}</span>
            {endpoint.suggestedCheckType && (
              <span className="px-1.5 py-0.5 bg-purple-500/20 text-purple-400 text-xs rounded border border-purple-500/30">
                {endpoint.suggestedCheckType}
              </span>
            )}
          </div>
        </div>
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="p-1 text-slate-400 hover:text-slate-200 transition-colors"
        >
          <svg
            className={`w-5 h-5 transform transition-transform ${isExpanded ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>

      {isExpanded && (
        <div className="px-3 pb-3 border-t border-slate-700/50 mt-1 pt-3 space-y-3">
          {endpoint.description && (
            <div>
              <label className="text-xs text-slate-500 uppercase">Description</label>
              <p className="text-sm text-slate-300">{endpoint.description}</p>
            </div>
          )}

          {endpoint.requestBody && Object.keys(endpoint.requestBody).length > 0 && (
            <div>
              <label className="text-xs text-slate-500 uppercase">Request Body Template</label>
              <pre className="mt-1 p-2 bg-slate-800/50 border border-slate-700/50 rounded text-xs font-mono text-slate-300 overflow-x-auto">
                {JSON.stringify(endpoint.requestBody, null, 2)}
              </pre>
            </div>
          )}

          {endpoint.responseFields && endpoint.responseFields.length > 0 && (
            <div>
              <label className="text-xs text-slate-500 uppercase">Response Fields</label>
              <div className="mt-1 space-y-1">
                {endpoint.responseFields.slice(0, 10).map((field) => (
                  <div key={field.path} className="flex items-center gap-2 text-sm">
                    <span className="font-mono text-slate-300">{field.path}</span>
                    <span className="text-slate-500">:</span>
                    <span className="text-slate-400">{field.type}</span>
                  </div>
                ))}
                {endpoint.responseFields.length > 10 && (
                  <p className="text-xs text-slate-500">
                    +{endpoint.responseFields.length - 10} more fields
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
