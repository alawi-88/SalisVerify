'use client';

import { useState, useMemo, useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, WorkflowStepV2, InputField, ProviderCatalogEntry, EndpointConfig } from '@/lib/api';
import { Spinner, StatusBadge, Alert } from '@/components/ui';
import TestResultsPanel from './TestResultsPanel';

interface WorkflowTestPanelProps {
  workflowId: string;
  steps: WorkflowStepV2[];
  workflowName: string;
  isActive: boolean;
}

interface StepResult {
  stepId: string;
  stepName: string;
  provider: string;
  checkType: string;
  status: 'success' | 'error' | 'skipped' | 'pending' | 'running';
  duration?: number;
  response?: Record<string, unknown>;
  error?: string;
  rulesEvaluated?: Array<{
    ruleName: string;
    matched: boolean;
    decision?: string;
    reason?: string;
  }>;
}

interface ExecutionResult {
  id: string;
  status: 'completed' | 'failed' | 'partial';
  decision: 'approved' | 'denied' | 'review';
  riskScore?: number;
  executionTime: number;
  steps: StepResult[];
}

// Extended input field with provider context
interface ExtendedInputField extends InputField {
  stepName: string;
  stepId: string;
  providerCode: string;
  providerName: string;
  checkType: string;
  checkTypeName: string;
}

// Provider-grouped fields for UI
interface ProviderFieldGroup {
  providerCode: string;
  providerName: string;
  stepId: string;
  stepName: string;
  checkType: string;
  checkTypeName: string;
  fields: ExtendedInputField[];
}

// ============================================
// Field Derivation Utilities
// ============================================

/**
 * Check if a field name is an authentication parameter (should be excluded)
 */
function isAuthParam(name: string): boolean {
  const lower = name.toLowerCase();
  return ['api_key', 'apikey', 'key', 'token', 'secret', 'password', 'auth', 'authorization'].includes(lower);
}

/**
 * Convert camelCase/snake_case field names to human-readable labels
 * e.g., crNumber -> "CR Number", phone_number -> "Phone Number"
 */
function formatFieldLabel(name: string): string {
  return name
    // Insert space before uppercase letters
    .replace(/([A-Z])/g, ' $1')
    // Replace underscores with spaces
    .replace(/_/g, ' ')
    // Insert space between letters and numbers
    .replace(/([a-z])([0-9])/g, '$1 $2')
    // Capitalize first letter
    .replace(/^./, s => s.toUpperCase())
    // Handle common abbreviations
    .replace(/\bCr\b/gi, 'CR')
    .replace(/\bId\b/gi, 'ID')
    .replace(/\bSsn\b/gi, 'SSN')
    .replace(/\bEin\b/gi, 'EIN')
    .replace(/\bDob\b/gi, 'DOB')
    .trim();
}

/**
 * Generate context-aware placeholder based on field name
 */
function generatePlaceholder(name: string): string {
  const lower = name.toLowerCase();

  // Phone numbers
  if (lower.includes('phone') || lower.includes('mobile') || lower.includes('tel')) {
    return '+966508665562';
  }

  // Saudi CR number
  if (lower.includes('cr') || lower.includes('commercial') || lower.includes('registration')) {
    return '7013995753';
  }

  // Email
  if (lower.includes('email')) {
    return 'user@example.com';
  }

  // Saudi National ID
  if (lower.includes('national') || lower.includes('iqama') || lower === 'id') {
    return '1234567890';
  }

  // SSN
  if (lower.includes('ssn')) {
    return '123-45-6789';
  }

  // Date fields
  if (lower.includes('date') || lower.includes('dob') || lower.includes('birth')) {
    return '1990-01-15';
  }

  // Names
  if (lower.includes('firstname') || lower.includes('first_name')) {
    return 'Mohammed';
  }
  if (lower.includes('lastname') || lower.includes('last_name')) {
    return 'Al-Saud';
  }
  if (lower.includes('name') && !lower.includes('company')) {
    return 'Mohammed Al-Saud';
  }

  // Business name
  if (lower.includes('company') || lower.includes('business')) {
    return 'Acme Corp Ltd';
  }

  return '';
}

/**
 * Generate helpful hint text based on field name
 */
function generateHelpText(name: string): string {
  const lower = name.toLowerCase();

  if (lower.includes('phone')) {
    return 'International format with country code (e.g., +966...)';
  }
  if (lower.includes('cr') || lower.includes('commercial')) {
    return '10-digit Saudi Commercial Registration number';
  }
  if (lower.includes('email')) {
    return 'Valid email address';
  }
  if (lower.includes('national') || lower.includes('iqama')) {
    return '10-digit Saudi National ID or Iqama number';
  }

  return '';
}

/**
 * Infer field type from field name
 */
function inferFieldType(name: string): 'text' | 'number' | 'date' {
  const lower = name.toLowerCase();

  if (lower.includes('date') || lower.includes('dob') || lower.includes('birth')) {
    return 'date';
  }
  if (lower.includes('amount') || lower.includes('score') || lower.includes('count') || lower.includes('age')) {
    return 'number';
  }

  return 'text';
}

/**
 * Extract placeholders from body template recursively
 */
function extractPlaceholdersFromBody(
  body: Record<string, unknown>,
  fields: InputField[],
  addedNames: Set<string>
): void {
  for (const [, value] of Object.entries(body)) {
    if (typeof value === 'string') {
      const match = value.match(/\{\{(\w+)\}\}/);
      if (match && !addedNames.has(match[1]) && !isAuthParam(match[1])) {
        addedNames.add(match[1]);
        fields.push(createDerivedField(match[1]));
      }
    } else if (typeof value === 'object' && value !== null) {
      extractPlaceholdersFromBody(value as Record<string, unknown>, fields, addedNames);
    }
  }
}

/**
 * Create a derived input field from a field name
 */
function createDerivedField(name: string): InputField {
  return {
    name,
    label: formatFieldLabel(name),
    type: inferFieldType(name),
    required: true,
    placeholder: generatePlaceholder(name),
    helpText: generateHelpText(name),
  };
}

/**
 * Derive input fields from endpoint configuration when input_fields is empty
 */
function deriveInputFieldsFromEndpointConfig(endpointConfig: EndpointConfig | undefined): InputField[] {
  if (!endpointConfig) return [];

  const fields: InputField[] = [];
  const addedNames = new Set<string>();

  // 1. Extract from path parameters: /v1/cr/{crNumber} -> crNumber
  if (endpointConfig.path) {
    const pathMatches = endpointConfig.path.match(/\{(\w+)\}/g) || [];
    for (const param of pathMatches) {
      const name = param.replace(/[{}]/g, '');
      if (!addedNames.has(name) && !isAuthParam(name)) {
        addedNames.add(name);
        fields.push(createDerivedField(name));
      }
    }
  }

  // 2. Extract from query template: {"phone": "{{phone}}"} -> phone
  if (endpointConfig.queryTemplate) {
    for (const [, value] of Object.entries(endpointConfig.queryTemplate)) {
      const match = String(value).match(/\{\{(\w+)\}\}/);
      if (match && !addedNames.has(match[1]) && !isAuthParam(match[1])) {
        addedNames.add(match[1]);
        fields.push(createDerivedField(match[1]));
      }
    }
  }

  // 3. Extract from body template (recursive)
  if (endpointConfig.bodyTemplate) {
    extractPlaceholdersFromBody(endpointConfig.bodyTemplate as Record<string, unknown>, fields, addedNames);
  }

  return fields;
}

// ============================================
// Provider Icons
// ============================================

const PROVIDER_ICONS: Record<string, string> = {
  wathiq: '🏛️',
  veriphone: '📱',
  equifax: '📊',
  experian: '📈',
  transunion: '📉',
  veriff: '🪪',
  ofac: '🛡️',
  default: '🔌',
};

function ProviderIcon({ provider }: { provider: string }) {
  return (
    <span className="text-lg" role="img" aria-label={provider}>
      {PROVIDER_ICONS[provider.toLowerCase()] || PROVIDER_ICONS.default}
    </span>
  );
}

// ============================================
// Main Component
// ============================================

export default function WorkflowTestPanel({
  workflowId,
  steps,
  workflowName,
  isActive,
}: WorkflowTestPanelProps) {
  const [inputValues, setInputValues] = useState<Record<string, string>>({});
  const [executionResult, setExecutionResult] = useState<ExecutionResult | null>(null);
  const [currentStep, setCurrentStep] = useState<number>(-1);
  // expandedSteps state removed - now handled by TestResultsPanel

  // Fetch provider catalog to get input fields and endpoint configs
  const { data: providers, isLoading: providersLoading } = useQuery({
    queryKey: ['providerCatalog'],
    queryFn: () => api.providerCatalog.list(),
    staleTime: 1000 * 60 * 5,
  });

  // Build input fields from workflow steps with provider context
  const { requiredInputFields, groupedByProvider } = useMemo(() => {
    if (!providers || !steps || steps.length === 0) {
      return { requiredInputFields: [], groupedByProvider: [] };
    }

    const allFields: ExtendedInputField[] = [];
    const groups: ProviderFieldGroup[] = [];
    const globalAddedNames = new Set<string>();

    for (const step of steps) {
      const provider = providers.find((p: ProviderCatalogEntry) => p.code === step.providerCode);
      if (!provider) continue;

      const checkType = provider.checkTypes?.find((ct) => ct.code === step.checkType);
      if (!checkType) continue;

      // Use input_fields if available, otherwise derive from endpoint_config
      let inputFields = checkType.inputFields || [];
      if (inputFields.length === 0 && checkType.endpointConfig) {
        inputFields = deriveInputFieldsFromEndpointConfig(checkType.endpointConfig);
      }

      // Build group for this step
      const stepFields: ExtendedInputField[] = [];

      for (const field of inputFields) {
        const extendedField: ExtendedInputField = {
          ...field,
          stepName: step.name,
          stepId: step.id,
          providerCode: step.providerCode,
          providerName: provider.name,
          checkType: step.checkType,
          checkTypeName: checkType.name,
        };

        stepFields.push(extendedField);

        // Add to global list if not already added
        if (!globalAddedNames.has(field.name)) {
          globalAddedNames.add(field.name);
          allFields.push(extendedField);
        }
      }

      if (stepFields.length > 0) {
        groups.push({
          providerCode: step.providerCode,
          providerName: provider.name,
          stepId: step.id,
          stepName: step.name,
          checkType: step.checkType,
          checkTypeName: checkType.name,
          fields: stepFields,
        });
      }
    }

    return { requiredInputFields: allFields, groupedByProvider: groups };
  }, [providers, steps]);

  // Load saved test values from localStorage on mount
  useEffect(() => {
    if (typeof window !== 'undefined' && workflowId) {
      const saved = localStorage.getItem(`workflow-test-${workflowId}`);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          setInputValues(parsed);
        } catch {
          // Ignore parse errors
        }
      }
    }
  }, [workflowId]);

  // Save test values to localStorage on change
  useEffect(() => {
    if (typeof window !== 'undefined' && workflowId && Object.keys(inputValues).length > 0) {
      localStorage.setItem(`workflow-test-${workflowId}`, JSON.stringify(inputValues));
    }
  }, [inputValues, workflowId]);

  // Execute workflow test mutation
  const executeMutation = useMutation({
    mutationFn: async (input: Record<string, unknown>) => {
      setExecutionResult(null);
      setCurrentStep(0);
      const result = await api.execute.testWorkflow(workflowId, input);
      return result;
    },
    onSuccess: (result) => {
      setExecutionResult(result as unknown as ExecutionResult);
      setCurrentStep(-1);
    },
    onError: (error) => {
      setCurrentStep(-1);
      console.error('Workflow execution failed:', error);
    },
  });

  const handleInputChange = (fieldName: string, value: string) => {
    setInputValues((prev) => ({ ...prev, [fieldName]: value }));
  };

  const handleFillSampleData = () => {
    const sampleData: Record<string, string> = {};
    for (const field of requiredInputFields) {
      if (field.placeholder) {
        sampleData[field.name] = field.placeholder;
      }
    }
    setInputValues(sampleData);
  };

  const handleClearData = () => {
    setInputValues({});
    if (typeof window !== 'undefined' && workflowId) {
      localStorage.removeItem(`workflow-test-${workflowId}`);
    }
  };

  const handleExecute = () => {
    executeMutation.mutate(inputValues);
  };

  // toggleStepExpansion removed - now handled by TestResultsPanel

  const isFormValid = useMemo(() => {
    return requiredInputFields
      .filter((f) => f.required)
      .every((f) => inputValues[f.name]?.trim());
  }, [requiredInputFields, inputValues]);

  // Decision color helpers moved to TestResultsPanel

  // Loading state
  if (providersLoading) {
    return (
      <div className="glass-card">
        <div className="flex items-center gap-3">
          <Spinner size="sm" />
          <span className="text-slate-400">Loading test configuration...</span>
        </div>
      </div>
    );
  }

  // No steps state
  if (steps.length === 0) {
    return (
      <div className="glass-card">
        <Alert type="info">
          Add at least one step to your workflow to test it.
        </Alert>
      </div>
    );
  }

  // No input fields state
  if (requiredInputFields.length === 0) {
    return (
      <div className="glass-card">
        <Alert type="warning">
          <div>
            <p className="font-medium">No input fields configured</p>
            <p className="text-sm mt-1">
              The providers in this workflow don't have input fields defined.
              Please configure input fields in the admin dashboard for each check type.
            </p>
          </div>
        </Alert>
      </div>
    );
  }

  return (
    <div className="glass-card">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-100">Test Workflow</h3>
          <p className="text-sm text-slate-400 mt-1">
            Execute this workflow with real API calls to verify it works correctly
          </p>
        </div>
        {!isActive && (
          <StatusBadge status="warning">Draft Mode</StatusBadge>
        )}
      </div>

      {/* Input Form - Grouped by Provider */}
      <div className="space-y-4 mb-4">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-medium text-slate-300">Test Input</h4>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleClearData}
              className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={handleFillSampleData}
              className="text-xs text-purple-400 hover:text-purple-300 transition-colors"
            >
              Fill Sample Data
            </button>
          </div>
        </div>

        {/* Provider-Grouped Input Fields */}
        {groupedByProvider.map((group, groupIndex) => (
          <div
            key={`${group.stepId}-${groupIndex}`}
            className="border border-slate-700/50 rounded-lg overflow-hidden"
          >
            {/* Provider Header */}
            <div className="bg-slate-800/50 px-4 py-2.5 border-b border-slate-700/50 flex items-center gap-3">
              <ProviderIcon provider={group.providerCode} />
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-200">{group.providerName}</span>
                  <span className="text-xs text-slate-500">•</span>
                  <span className="text-xs text-slate-400">{group.checkTypeName}</span>
                </div>
                <span className="text-xs text-slate-500">Step {groupIndex + 1}: {group.stepName}</span>
              </div>
            </div>

            {/* Fields */}
            <div className="p-4 bg-slate-800/20">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {group.fields.map((field) => (
                  <div key={`${group.stepId}-${field.name}`}>
                    <label className="label">
                      {field.label}
                      {field.required && <span className="text-red-400 ml-1">*</span>}
                    </label>
                    {field.type === 'select' && field.options ? (
                      <select
                        className="select"
                        value={inputValues[field.name] || ''}
                        onChange={(e) => handleInputChange(field.name, e.target.value)}
                      >
                        <option value="">Select...</option>
                        {field.options.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : field.type === 'checkbox' ? (
                      <label className="flex items-center">
                        <input
                          type="checkbox"
                          checked={inputValues[field.name] === 'true'}
                          onChange={(e) => handleInputChange(field.name, e.target.checked ? 'true' : 'false')}
                          className="mr-2 accent-purple-500"
                        />
                        <span className="text-sm text-slate-300">{field.label}</span>
                      </label>
                    ) : (
                      <input
                        type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
                        className="input"
                        placeholder={field.placeholder}
                        value={inputValues[field.name] || ''}
                        onChange={(e) => handleInputChange(field.name, e.target.value)}
                      />
                    )}
                    {field.helpText && (
                      <p className="text-xs text-slate-500 mt-1">{field.helpText}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}

        {/* Execute Button */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleExecute}
            disabled={!isFormValid || executeMutation.isPending}
            className="btn-primary"
          >
            {executeMutation.isPending ? (
              <>
                <Spinner size="sm" />
                <span className="ml-2">Executing...</span>
              </>
            ) : (
              <>
                <PlayIcon className="w-4 h-4 mr-2" />
                Run Test
              </>
            )}
          </button>
        </div>
      </div>

      {/* Execution Progress */}
      {executeMutation.isPending && (
        <div className="border border-slate-700/50 rounded-lg p-4 bg-slate-800/30 mb-4">
          <div className="flex items-center gap-3 mb-4">
            <Spinner size="md" />
            <div>
              <p className="text-slate-100 font-medium">Executing Workflow...</p>
              <p className="text-sm text-slate-400">
                Calling real provider APIs and evaluating rules
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {steps.map((step, index) => (
              <div
                key={step.id}
                className={`flex items-center gap-2 text-sm ${
                  index === currentStep ? 'text-purple-400' :
                  index < currentStep ? 'text-green-400' : 'text-slate-500'
                }`}
              >
                {index === currentStep ? (
                  <Spinner size="sm" />
                ) : index < currentStep ? (
                  <CheckIcon className="w-4 h-4" />
                ) : (
                  <div className="w-4 h-4 rounded-full border border-slate-600" />
                )}
                <span>{step.name || `Step ${index + 1}`}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Execution Error */}
      {executeMutation.isError && (
        <Alert type="danger">
          <div>
            <p className="font-medium">Execution Failed</p>
            <p className="text-sm mt-1">
              {(executeMutation.error as Error)?.message || 'An unexpected error occurred'}
            </p>
          </div>
        </Alert>
      )}

      {/* Execution Results - Using New TestResultsPanel */}
      {executionResult && (
        <TestResultsPanel
          result={executionResult}
          onRunAgain={() => {
            setExecutionResult(null);
            handleExecute();
          }}
          onEditRules={() => {
            // Switch to Steps tab - this would be handled by parent component
            console.log('Edit rules clicked');
          }}
          canPublish={!isActive}
        />
      )}
    </div>
  );
}

// ============================================
// Icon Components
// ============================================

function PlayIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
    </svg>
  );
}

// ChevronIcon moved to TestResultsPanel
