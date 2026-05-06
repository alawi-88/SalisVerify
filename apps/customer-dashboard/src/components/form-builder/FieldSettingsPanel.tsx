'use client';

import { useState } from 'react';
import {
  FormFieldConfig,
  FieldBinding,
  FieldVisibilityRule,
  AvailableField,
} from '@/lib/api';

interface FieldSettingsPanelProps {
  field: FormFieldConfig | null;
  sectionId: string | null;
  availableFields: AvailableField[];
  allFields: FormFieldConfig[];
  onUpdate: (fieldId: string, updates: Partial<FormFieldConfig>) => void;
  onClose: () => void;
}

/**
 * FieldSettingsPanel - Right panel for field configuration
 *
 * Shows when a field is selected:
 * - Basic settings (label, name, placeholder, help text)
 * - Validation rules
 * - Workflow bindings
 * - Visibility rules
 */
export function FieldSettingsPanel({
  field,
  sectionId,
  availableFields,
  allFields,
  onUpdate,
  onClose,
}: FieldSettingsPanelProps) {
  const [activeTab, setActiveTab] = useState<'basic' | 'bindings' | 'visibility'>('basic');

  if (!field) {
    return (
      <div className="glass-card h-full flex flex-col items-center justify-center text-center p-6">
        <svg
          className="w-12 h-12 text-slate-600 mb-4"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
          />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
        <p className="text-slate-400 mb-2">No field selected</p>
        <p className="text-sm text-slate-500">
          Click a field in the canvas to edit its settings
        </p>
      </div>
    );
  }

  const update = (updates: Partial<FormFieldConfig>) => {
    onUpdate(field.id, updates);
  };

  // Get other fields for visibility rules (exclude current field)
  const otherFields = allFields.filter((f) => f.id !== field.id);

  return (
    <div className="glass-card h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/50">
        <h3 className="text-slate-100 font-medium">Field Settings</h3>
        <button
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-slate-300 transition-colors"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-700/50">
        <button
          onClick={() => setActiveTab('basic')}
          className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === 'basic'
              ? 'text-purple-400 border-b-2 border-purple-500'
              : 'text-slate-400 hover:text-slate-300'
          }`}
        >
          Basic
        </button>
        <button
          onClick={() => setActiveTab('bindings')}
          className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === 'bindings'
              ? 'text-purple-400 border-b-2 border-purple-500'
              : 'text-slate-400 hover:text-slate-300'
          }`}
        >
          Bindings
          {field.bindings.length > 0 && (
            <span className="ml-1 px-1.5 py-0.5 text-xs rounded-full bg-green-500/20 text-green-400">
              {field.bindings.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('visibility')}
          className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === 'visibility'
              ? 'text-purple-400 border-b-2 border-purple-500'
              : 'text-slate-400 hover:text-slate-300'
          }`}
        >
          Visibility
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-4">
        {activeTab === 'basic' && (
          <BasicSettings field={field} onUpdate={update} />
        )}
        {activeTab === 'bindings' && (
          <BindingsSettings
            field={field}
            availableFields={availableFields}
            onUpdate={update}
          />
        )}
        {activeTab === 'visibility' && (
          <VisibilitySettings
            field={field}
            otherFields={otherFields}
            onUpdate={update}
          />
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Basic Settings Tab
// ============================================================================

function BasicSettings({
  field,
  onUpdate,
}: {
  field: FormFieldConfig;
  onUpdate: (updates: Partial<FormFieldConfig>) => void;
}) {
  return (
    <div className="space-y-4">
      {/* Label */}
      <div>
        <label className="block text-sm font-medium text-slate-300 mb-1">
          Label
        </label>
        <input
          type="text"
          value={field.label}
          onChange={(e) => onUpdate({ label: e.target.value })}
          className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
        />
      </div>

      {/* Field Name */}
      <div>
        <label className="block text-sm font-medium text-slate-300 mb-1">
          Field Name
        </label>
        <input
          type="text"
          value={field.name}
          onChange={(e) =>
            onUpdate({ name: e.target.value.replace(/[^a-zA-Z0-9_]/g, '_') })
          }
          className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
        />
        <p className="text-xs text-slate-500 mt-1">
          Used in form submission data
        </p>
      </div>

      {/* Type */}
      <div>
        <label className="block text-sm font-medium text-slate-300 mb-1">
          Type
        </label>
        <select
          value={field.type}
          onChange={(e) =>
            onUpdate({ type: e.target.value as FormFieldConfig['type'] })
          }
          className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
        >
          <option value="text">Text</option>
          <option value="number">Number</option>
          <option value="email">Email</option>
          <option value="phone">Phone</option>
          <option value="date">Date</option>
          <option value="select">Dropdown</option>
          <option value="checkbox">Checkbox</option>
          <option value="textarea">Text Area</option>
        </select>
      </div>

      {/* Placeholder */}
      <div>
        <label className="block text-sm font-medium text-slate-300 mb-1">
          Placeholder
        </label>
        <input
          type="text"
          value={field.placeholder || ''}
          onChange={(e) => onUpdate({ placeholder: e.target.value })}
          className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
        />
      </div>

      {/* Help Text */}
      <div>
        <label className="block text-sm font-medium text-slate-300 mb-1">
          Help Text
        </label>
        <textarea
          value={field.helpText || ''}
          onChange={(e) => onUpdate({ helpText: e.target.value })}
          rows={2}
          className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/50 resize-none"
        />
      </div>

      {/* Required */}
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="required"
          checked={field.required}
          onChange={(e) => onUpdate({ required: e.target.checked })}
          className="w-4 h-4 rounded border-slate-600 text-purple-500 focus:ring-purple-500/50 bg-slate-800"
        />
        <label htmlFor="required" className="text-sm text-slate-300">
          Required field
        </label>
      </div>

      {/* Options for select type */}
      {field.type === 'select' && (
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-2">
            Options
          </label>
          <div className="space-y-2">
            {(field.options || []).map((option, index) => (
              <div key={index} className="flex gap-2">
                <input
                  type="text"
                  value={option.value}
                  onChange={(e) => {
                    const newOptions = [...(field.options || [])];
                    newOptions[index] = { ...option, value: e.target.value };
                    onUpdate({ options: newOptions });
                  }}
                  placeholder="Value"
                  className="flex-1 px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                />
                <input
                  type="text"
                  value={option.label}
                  onChange={(e) => {
                    const newOptions = [...(field.options || [])];
                    newOptions[index] = { ...option, label: e.target.value };
                    onUpdate({ options: newOptions });
                  }}
                  placeholder="Label"
                  className="flex-1 px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                />
                <button
                  onClick={() => {
                    const newOptions = (field.options || []).filter(
                      (_, i) => i !== index
                    );
                    onUpdate({ options: newOptions });
                  }}
                  className="p-2 text-slate-500 hover:text-red-400 transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
            <button
              onClick={() => {
                const newOptions = [
                  ...(field.options || []),
                  { value: '', label: '' },
                ];
                onUpdate({ options: newOptions });
              }}
              className="w-full py-2 text-sm text-purple-400 border border-dashed border-purple-500/50 rounded-lg hover:bg-purple-500/10 transition-colors"
            >
              + Add Option
            </button>
          </div>
        </div>
      )}

      {/* Validation */}
      <div className="pt-4 border-t border-slate-700/50">
        <h4 className="text-sm font-medium text-slate-300 mb-3">Validation</h4>

        {field.type === 'text' || field.type === 'textarea' ? (
          <>
            <div className="grid grid-cols-2 gap-2 mb-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Min Length
                </label>
                <input
                  type="number"
                  value={field.validation?.minLength || ''}
                  onChange={(e) =>
                    onUpdate({
                      validation: {
                        ...field.validation,
                        minLength: e.target.value ? parseInt(e.target.value) : undefined,
                      },
                    })
                  }
                  className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Max Length
                </label>
                <input
                  type="number"
                  value={field.validation?.maxLength || ''}
                  onChange={(e) =>
                    onUpdate({
                      validation: {
                        ...field.validation,
                        maxLength: e.target.value ? parseInt(e.target.value) : undefined,
                      },
                    })
                  }
                  className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Pattern (Regex)
              </label>
              <input
                type="text"
                value={field.validation?.pattern || ''}
                onChange={(e) =>
                  onUpdate({
                    validation: { ...field.validation, pattern: e.target.value },
                  })
                }
                placeholder="e.g., ^[0-9]{10}$"
                className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-purple-500/50"
              />
            </div>
          </>
        ) : field.type === 'number' ? (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Min</label>
              <input
                type="number"
                value={field.validation?.min ?? ''}
                onChange={(e) =>
                  onUpdate({
                    validation: {
                      ...field.validation,
                      min: e.target.value ? parseFloat(e.target.value) : undefined,
                    },
                  })
                }
                className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Max</label>
              <input
                type="number"
                value={field.validation?.max ?? ''}
                onChange={(e) =>
                  onUpdate({
                    validation: {
                      ...field.validation,
                      max: e.target.value ? parseFloat(e.target.value) : undefined,
                    },
                  })
                }
                className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
              />
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500 italic">
            No validation options for this field type
          </p>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Bindings Settings Tab
// ============================================================================

function BindingsSettings({
  field,
  availableFields,
  onUpdate,
}: {
  field: FormFieldConfig;
  availableFields: AvailableField[];
  onUpdate: (updates: Partial<FormFieldConfig>) => void;
}) {
  const addBinding = () => {
    if (availableFields.length === 0) return;

    const firstAvailable = availableFields[0];
    const newBinding: FieldBinding = {
      workflowId: firstAvailable.workflowId,
      stepId: firstAvailable.stepId,
      providerFieldName: firstAvailable.field.name,
    };

    onUpdate({ bindings: [...field.bindings, newBinding] });
  };

  const updateBinding = (index: number, updates: Partial<FieldBinding>) => {
    const newBindings = [...field.bindings];
    newBindings[index] = { ...newBindings[index], ...updates };
    onUpdate({ bindings: newBindings });
  };

  const removeBinding = (index: number) => {
    const newBindings = field.bindings.filter((_, i) => i !== index);
    onUpdate({ bindings: newBindings });
  };

  // Group available fields by workflow
  const fieldsByWorkflow = availableFields.reduce((acc, af) => {
    if (!acc[af.workflowId]) {
      acc[af.workflowId] = {
        workflowName: af.workflowName,
        fields: [],
      };
    }
    acc[af.workflowId].fields.push(af);
    return acc;
  }, {} as Record<string, { workflowName: string; fields: AvailableField[] }>);

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-slate-400 mb-4">
          Bind this field to workflow step inputs. The field value will be sent
          to the linked API fields when the form is submitted.
        </p>
      </div>

      {field.bindings.length === 0 ? (
        <div className="text-center py-8 border-2 border-dashed border-slate-700 rounded-lg">
          <p className="text-slate-500 text-sm mb-3">No bindings configured</p>
          {availableFields.length > 0 ? (
            <button
              onClick={addBinding}
              className="px-4 py-2 text-sm text-purple-400 border border-purple-500/50 rounded-lg hover:bg-purple-500/10 transition-colors"
            >
              + Add Binding
            </button>
          ) : (
            <p className="text-xs text-slate-600">
              No workflow fields available to bind
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {field.bindings.map((binding, index) => {
            const availableField = availableFields.find(
              (af) =>
                af.workflowId === binding.workflowId &&
                af.stepId === binding.stepId &&
                af.field.name === binding.providerFieldName
            );

            return (
              <div
                key={index}
                className="p-3 bg-slate-800/30 border border-slate-700 rounded-lg"
              >
                <div className="flex items-start justify-between mb-2">
                  <span className="text-sm text-slate-300 font-medium">
                    Binding {index + 1}
                  </span>
                  <button
                    onClick={() => removeBinding(index)}
                    className="p-1 text-slate-500 hover:text-red-400 transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                <div className="space-y-2">
                  {/* Workflow */}
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Workflow
                    </label>
                    <select
                      value={binding.workflowId}
                      onChange={(e) => {
                        const newWorkflowId = e.target.value;
                        const firstField = availableFields.find(
                          (af) => af.workflowId === newWorkflowId
                        );
                        updateBinding(index, {
                          workflowId: newWorkflowId,
                          stepId: firstField?.stepId || '',
                          providerFieldName: firstField?.field.name || '',
                        });
                      }}
                      className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                    >
                      {Object.entries(fieldsByWorkflow).map(
                        ([workflowId, { workflowName }]) => (
                          <option key={workflowId} value={workflowId}>
                            {workflowName}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  {/* Step + Field */}
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      API Field
                    </label>
                    <select
                      value={`${binding.stepId}:${binding.providerFieldName}`}
                      onChange={(e) => {
                        const [stepId, fieldName] = e.target.value.split(':');
                        updateBinding(index, {
                          stepId,
                          providerFieldName: fieldName,
                        });
                      }}
                      className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                    >
                      {availableFields
                        .filter((af) => af.workflowId === binding.workflowId)
                        .map((af) => (
                          <option
                            key={`${af.stepId}:${af.field.name}`}
                            value={`${af.stepId}:${af.field.name}`}
                          >
                            {af.stepName} → {af.field.label}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                {availableField && (
                  <div className="mt-2 text-xs text-slate-500">
                    <span className="text-slate-400">Provider:</span>{' '}
                    {availableField.providerCode} ({availableField.checkType})
                  </div>
                )}
              </div>
            );
          })}

          {availableFields.length > 0 && (
            <button
              onClick={addBinding}
              className="w-full py-2 text-sm text-purple-400 border border-dashed border-purple-500/50 rounded-lg hover:bg-purple-500/10 transition-colors"
            >
              + Add Another Binding
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Visibility Settings Tab
// ============================================================================

function VisibilitySettings({
  field,
  otherFields,
  onUpdate,
}: {
  field: FormFieldConfig;
  otherFields: FormFieldConfig[];
  onUpdate: (updates: Partial<FormFieldConfig>) => void;
}) {
  const visibilityRules = field.visibilityRules || { logic: 'AND', conditions: [] };

  const addCondition = () => {
    if (otherFields.length === 0) return;

    const newCondition = {
      fieldId: otherFields[0].id,
      operator: 'equals' as const,
      value: '',
    };

    onUpdate({
      visibilityRules: {
        ...visibilityRules,
        conditions: [...visibilityRules.conditions, newCondition],
      },
    });
  };

  const updateCondition = (
    index: number,
    updates: Partial<{ fieldId: string; operator: string; value: unknown }>
  ) => {
    const newConditions = [...visibilityRules.conditions];
    newConditions[index] = { ...newConditions[index], ...updates } as any;
    onUpdate({
      visibilityRules: { ...visibilityRules, conditions: newConditions },
    });
  };

  const removeCondition = (index: number) => {
    const newConditions = visibilityRules.conditions.filter((_, i) => i !== index);
    onUpdate({
      visibilityRules:
        newConditions.length === 0
          ? undefined
          : { ...visibilityRules, conditions: newConditions },
    });
  };

  const operators = [
    { value: 'equals', label: 'Equals' },
    { value: 'not_equals', label: 'Not Equals' },
    { value: 'contains', label: 'Contains' },
    { value: 'is_empty', label: 'Is Empty' },
    { value: 'is_not_empty', label: 'Is Not Empty' },
    { value: 'greater_than', label: 'Greater Than' },
    { value: 'less_than', label: 'Less Than' },
  ];

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-slate-400 mb-4">
          Show or hide this field based on the values of other fields.
        </p>
      </div>

      {visibilityRules.conditions.length === 0 ? (
        <div className="text-center py-8 border-2 border-dashed border-slate-700 rounded-lg">
          <p className="text-slate-500 text-sm mb-3">
            Always visible (no conditions)
          </p>
          {otherFields.length > 0 ? (
            <button
              onClick={addCondition}
              className="px-4 py-2 text-sm text-purple-400 border border-purple-500/50 rounded-lg hover:bg-purple-500/10 transition-colors"
            >
              + Add Condition
            </button>
          ) : (
            <p className="text-xs text-slate-600">
              Add more fields to enable visibility rules
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Logic Toggle */}
          <div className="flex items-center gap-4 p-3 bg-slate-800/30 border border-slate-700 rounded-lg">
            <span className="text-sm text-slate-300">Show when</span>
            <div className="flex">
              <button
                onClick={() =>
                  onUpdate({
                    visibilityRules: { ...visibilityRules, logic: 'AND' },
                  })
                }
                className={`px-3 py-1 text-xs rounded-l-lg border ${
                  visibilityRules.logic === 'AND'
                    ? 'bg-purple-500/20 text-purple-400 border-purple-500/50'
                    : 'text-slate-400 border-slate-700 hover:border-slate-600'
                }`}
              >
                ALL
              </button>
              <button
                onClick={() =>
                  onUpdate({
                    visibilityRules: { ...visibilityRules, logic: 'OR' },
                  })
                }
                className={`px-3 py-1 text-xs rounded-r-lg border-t border-r border-b ${
                  visibilityRules.logic === 'OR'
                    ? 'bg-purple-500/20 text-purple-400 border-purple-500/50'
                    : 'text-slate-400 border-slate-700 hover:border-slate-600'
                }`}
              >
                ANY
              </button>
            </div>
            <span className="text-sm text-slate-300">conditions match</span>
          </div>

          {/* Conditions */}
          {visibilityRules.conditions.map((condition, index) => {
            const targetField = otherFields.find((f) => f.id === condition.fieldId);
            const showValueInput = !['is_empty', 'is_not_empty'].includes(
              condition.operator
            );

            return (
              <div
                key={index}
                className="p-3 bg-slate-800/30 border border-slate-700 rounded-lg"
              >
                <div className="flex items-start justify-between mb-2">
                  <span className="text-xs text-slate-500">
                    Condition {index + 1}
                  </span>
                  <button
                    onClick={() => removeCondition(index)}
                    className="p-1 text-slate-500 hover:text-red-400 transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                <div className="space-y-2">
                  {/* Field */}
                  <select
                    value={condition.fieldId}
                    onChange={(e) =>
                      updateCondition(index, { fieldId: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  >
                    {otherFields.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>

                  {/* Operator */}
                  <select
                    value={condition.operator}
                    onChange={(e) =>
                      updateCondition(index, { operator: e.target.value as any })
                    }
                    className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  >
                    {operators.map((op) => (
                      <option key={op.value} value={op.value}>
                        {op.label}
                      </option>
                    ))}
                  </select>

                  {/* Value */}
                  {showValueInput && (
                    <input
                      type="text"
                      value={String(condition.value || '')}
                      onChange={(e) =>
                        updateCondition(index, { value: e.target.value })
                      }
                      placeholder="Value"
                      className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                    />
                  )}
                </div>
              </div>
            );
          })}

          {otherFields.length > 0 && (
            <button
              onClick={addCondition}
              className="w-full py-2 text-sm text-purple-400 border border-dashed border-purple-500/50 rounded-lg hover:bg-purple-500/10 transition-colors"
            >
              + Add Condition
            </button>
          )}
        </div>
      )}
    </div>
  );
}
