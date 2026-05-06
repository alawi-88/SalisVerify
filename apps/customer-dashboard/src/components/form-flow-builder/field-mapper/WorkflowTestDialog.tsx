'use client';

import { useState, useEffect } from 'react';
import { Workflow, api } from '@/lib/api';

interface WorkflowTestDialogProps {
  isOpen: boolean;
  onClose: () => void;
  workflow: Workflow;
  onTestComplete: (response: WorkflowTestResponse) => void;
}

export interface WorkflowTestResponse {
  id: string;
  status: 'completed' | 'failed' | 'partial';
  decision: string;
  riskScore: number;
  steps: Array<{
    stepId: string;
    stepName: string;
    provider: string;
    checkType: string;
    status: 'success' | 'error' | 'skipped';
    duration: number;
    response: Record<string, unknown>;
    error?: string;
  }>;
}

/**
 * WorkflowTestDialog - Modal for testing a workflow and capturing response schema
 *
 * This dialog allows users to:
 * 1. Enter test input data for the workflow
 * 2. Execute a test run of the workflow
 * 3. View the response structure
 * 4. Proceed to field mapping with the captured schema
 */
export function WorkflowTestDialog({
  isOpen,
  onClose,
  workflow,
  onTestComplete,
}: WorkflowTestDialogProps) {
  const [testInputs, setTestInputs] = useState<Record<string, string>>({});
  const [isExecuting, setIsExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WorkflowTestResponse | null>(null);

  // Determine required inputs based on workflow steps
  const requiredInputs = getRequiredInputs(workflow);

  // Reset state when dialog opens
  useEffect(() => {
    if (isOpen) {
      setTestInputs({});
      setError(null);
      setResult(null);
    }
  }, [isOpen]);

  const handleInputChange = (field: string, value: string) => {
    setTestInputs((prev) => ({ ...prev, [field]: value }));
  };

  const handleExecuteTest = async () => {
    setIsExecuting(true);
    setError(null);

    try {
      // Call the workflow test endpoint
      const response = await api.execute.testWorkflow(workflow.id, testInputs);

      // Transform the response to our format
      const testResponse: WorkflowTestResponse = {
        id: response.id || `test_${Date.now()}`,
        status: response.status || 'completed',
        decision: response.decision || 'approved',
        riskScore: response.riskScore || 0,
        steps: (response.steps || []).map((step: any) => ({
          stepId: step.stepId || step.id,
          stepName: step.stepName || step.name || 'Unknown Step',
          provider: step.provider || step.providerCode,
          checkType: step.checkType,
          status: step.status,
          duration: step.duration || step.latencyMs || 0,
          response: step.response || step.data || {},
          error: step.error,
        })),
      };

      setResult(testResponse);
    } catch (err: any) {
      console.error('Workflow test failed:', err);
      setError(err.message || 'Failed to execute workflow test');
    } finally {
      setIsExecuting(false);
    }
  };

  const handleProceedToMapping = () => {
    if (result) {
      onTestComplete(result);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Dialog */}
      <div className="relative w-full max-w-2xl max-h-[80vh] overflow-hidden bg-slate-900 rounded-xl border border-slate-700 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">Test Workflow</h2>
            <p className="text-sm text-slate-400 mt-0.5">{workflow.name}</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto max-h-[calc(80vh-140px)]">
          {!result ? (
            <>
              {/* Test Input Form */}
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-medium text-slate-300 mb-2">Test Input Data</h3>
                  <p className="text-xs text-slate-500 mb-4">
                    Enter sample data to test the workflow. The response will be used for field mapping.
                  </p>
                </div>

                {requiredInputs.length > 0 ? (
                  <div className="space-y-3">
                    {requiredInputs.map((input) => (
                      <div key={input.name}>
                        <label className="block text-xs text-slate-400 mb-1">
                          {input.label}
                          {input.required && <span className="text-red-400 ml-1">*</span>}
                        </label>
                        <input
                          type={input.type || 'text'}
                          value={testInputs[input.name] || ''}
                          onChange={(e) => handleInputChange(input.name, e.target.value)}
                          placeholder={input.placeholder}
                          className="w-full px-3 py-2 text-sm bg-slate-800 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-colors"
                        />
                        {input.hint && (
                          <p className="text-xs text-slate-500 mt-1">{input.hint}</p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-sm text-slate-500 text-center py-4">
                    No specific inputs required. Click "Run Test" to execute the workflow.
                  </div>
                )}

                {/* Error Display */}
                {error && (
                  <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg">
                    <p className="text-sm text-red-400">{error}</p>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Test Result Display */}
              <div className="space-y-4">
                {/* Status Summary */}
                <div className="flex items-center gap-3 p-3 bg-slate-800/50 rounded-lg">
                  <div className={`w-3 h-3 rounded-full ${
                    result.status === 'completed' ? 'bg-green-500' :
                    result.status === 'partial' ? 'bg-yellow-500' : 'bg-red-500'
                  }`} />
                  <div>
                    <span className="text-sm font-medium text-slate-200 capitalize">
                      {result.status}
                    </span>
                    <span className="text-sm text-slate-400 ml-2">
                      - Decision: {result.decision}
                    </span>
                  </div>
                </div>

                {/* Step Results */}
                <div>
                  <h3 className="text-sm font-medium text-slate-300 mb-2">Step Results</h3>
                  <div className="space-y-2">
                    {result.steps.map((step, index) => (
                      <div
                        key={step.stepId || index}
                        className="p-3 bg-slate-800/30 border border-slate-700/50 rounded-lg"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm font-medium text-slate-200">
                            {step.stepName}
                          </span>
                          <span className={`text-xs px-2 py-0.5 rounded ${
                            step.status === 'success' ? 'bg-green-500/20 text-green-400' :
                            step.status === 'error' ? 'bg-red-500/20 text-red-400' :
                            'bg-slate-600/20 text-slate-400'
                          }`}>
                            {step.status}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {step.provider} / {step.checkType}
                          {step.duration > 0 && ` - ${step.duration}ms`}
                        </div>
                        {step.status === 'success' && step.response && (
                          <div className="mt-2 text-xs text-slate-400">
                            <span className="text-purple-400">
                              {Object.keys(step.response).length} fields available
                            </span>
                          </div>
                        )}
                        {step.error && (
                          <div className="mt-2 text-xs text-red-400">
                            Error: {step.error}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Success Message */}
                {result.steps.some(s => s.status === 'success' && Object.keys(s.response || {}).length > 0) && (
                  <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-lg">
                    <p className="text-sm text-purple-300">
                      Response captured! Click "Proceed to Field Mapping" to map workflow fields to your form.
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-700 bg-slate-800/30">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-slate-100 transition-colors"
          >
            Cancel
          </button>

          {!result ? (
            <button
              onClick={handleExecuteTest}
              disabled={isExecuting}
              className="px-4 py-2 text-sm font-medium bg-purple-600 hover:bg-purple-500 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {isExecuting ? (
                <>
                  <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Running...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Run Test
                </>
              )}
            </button>
          ) : (
            <>
              <button
                onClick={() => setResult(null)}
                className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-slate-100 border border-slate-600 rounded-lg transition-colors"
              >
                Run Again
              </button>
              <button
                onClick={handleProceedToMapping}
                className="px-4 py-2 text-sm font-medium bg-purple-600 hover:bg-purple-500 text-white rounded-lg transition-colors flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
                Proceed to Field Mapping
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Determine required inputs based on workflow definition
 */
interface RequiredInput {
  name: string;
  label: string;
  type: string;
  required: boolean;
  placeholder?: string;
  hint?: string;
}

function getRequiredInputs(workflow: Workflow): RequiredInput[] {
  const inputs: RequiredInput[] = [];

  // Parse workflow definition to find required subject fields
  const definition = workflow.definition as any;
  if (!definition?.steps) return inputs;

  // Check each step for provider-specific required inputs
  for (const step of definition.steps) {
    const providerCode = step.providerCode?.toLowerCase();

    // Add common inputs based on provider type
    if (providerCode?.includes('wathiq') || providerCode?.includes('cr')) {
      if (!inputs.find(i => i.name === 'crNumber')) {
        inputs.push({
          name: 'crNumber',
          label: 'CR Number',
          type: 'text',
          required: true,
          placeholder: 'e.g., 7013995753',
          hint: 'Enter a valid 10-digit Commercial Registration number',
        });
      }
    }

    if (providerCode?.includes('phone')) {
      if (!inputs.find(i => i.name === 'phone')) {
        inputs.push({
          name: 'phone',
          label: 'Phone Number',
          type: 'tel',
          required: true,
          placeholder: 'e.g., +966544567890',
          hint: 'Enter a phone number with country code',
        });
      }
    }

    if (providerCode?.includes('email') || providerCode?.includes('verify')) {
      if (!inputs.find(i => i.name === 'email')) {
        inputs.push({
          name: 'email',
          label: 'Email Address',
          type: 'email',
          required: true,
          placeholder: 'e.g., user@example.com',
        });
      }
    }
  }

  // If no specific inputs identified, add generic ID input
  if (inputs.length === 0) {
    inputs.push({
      name: 'id',
      label: 'Identifier',
      type: 'text',
      required: false,
      placeholder: 'Enter an ID or reference number',
      hint: 'This will be passed to the workflow as the primary identifier',
    });
  }

  return inputs;
}

export default WorkflowTestDialog;
