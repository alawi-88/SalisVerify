'use client';

import { useState, useCallback, useEffect } from 'react';
import {
  FormFlow,
  FormFlowSection,
  FormFlowField,
  UpdateFormFlowInput,
  Workflow,
  EnrichmentPipeline,
  DecisionRule,
  api,
} from '@/lib/api';
import { FlowCanvas } from './FlowCanvas';
import { AddSectionPanel } from './AddSectionPanel';
import { SectionSettingsPanel } from './SectionSettingsPanel';
import { MappingCanvas, WorkflowTestResponse } from './field-mapper';
import { PipelineBuilder, ProviderOption } from './PipelineBuilder';
import { DecisionRulesBuilder } from './DecisionRulesBuilder';
import { UnifiedFlowDiagram } from './UnifiedFlowDiagram';
import Link from 'next/link';

type BuilderTab = 'sections' | 'pipelines' | 'rules' | 'flow';

interface FormFlowBuilderProps {
  formFlow: FormFlow;
  workflows: Workflow[];
  onUpdate: (updates: Partial<UpdateFormFlowInput>) => void;
}

/**
 * FormFlowBuilder - Main visual builder for form flows
 *
 * Layout:
 * ┌─────────────────────────────────────────────────────────────────────────┐
 * │ ADD SECTIONS  │     FLOW CANVAS               │   SECTION SETTINGS      │
 * │               │                               │                         │
 * │ [+ Section]   │  Section 1 (Initial)          │   Settings for selected │
 * │               │     │                         │   section               │
 * │ Connected     │     ├── Verified → Section 2  │                         │
 * │ Workflows:    │     └── Denied → Section 3    │   - Trigger             │
 * │ - CR Check    │                               │   - Fields              │
 * │               │  Section 2 (Silent)           │   - On Complete         │
 * │               │     └── Verified → Success    │   - Branches            │
 * │               │                               │                         │
 * └───────────────┴───────────────────────────────┴─────────────────────────┘
 */
export function FormFlowBuilder({
  formFlow,
  workflows,
  onUpdate,
}: FormFlowBuilderProps) {
  const [activeTab, setActiveTab] = useState<BuilderTab>('sections');
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(
    formFlow.sections[0]?.id || null
  );

  // State for visual field mapper
  const [isMappingCanvasOpen, setIsMappingCanvasOpen] = useState(false);
  const [testDataBySectionId, setTestDataBySectionId] = useState<Record<string, WorkflowTestResponse>>({});

  // State for providers (fetched for pipelines tab)
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [providersLoading, setProvidersLoading] = useState(false);

  // Fetch providers when switching to pipelines or rules tab
  useEffect(() => {
    if ((activeTab === 'pipelines' || activeTab === 'rules') && providers.length === 0 && !providersLoading) {
      setProvidersLoading(true);
      fetchProviders();
    }
  }, [activeTab, providers.length, providersLoading]);

  const fetchProviders = async () => {
    try {
      // Fetch configured providers
      const configuredProviders = await api.providers.listConfigured();

      // For each provider, fetch its check types
      const providerOptions: ProviderOption[] = await Promise.all(
        configuredProviders.map(async (provider) => {
          try {
            const checkTypes = await api.providerCatalog.getCheckTypes(provider.providerCode);
            return {
              code: provider.providerCode,
              name: provider.name,
              checkTypes: checkTypes.map((ct) => ({
                code: ct.code,
                name: ct.name,
                inputFields: (ct.inputFields || []) as Array<{ name: string; label: string; type: string; required: boolean }>,
                sampleResponse: ct.sampleResponse,
              })),
            };
          } catch {
            return {
              code: provider.providerCode,
              name: provider.name,
              checkTypes: [],
            };
          }
        })
      );

      setProviders(providerOptions);
    } catch (error) {
      console.error('Failed to fetch providers:', error);
    } finally {
      setProvidersLoading(false);
    }
  };

  // Get selected section
  const selectedSection = selectedSectionId
    ? formFlow.sections.find((s) => s.id === selectedSectionId) ?? null
    : null;

  // Add a new section
  const handleAddSection = useCallback((sectionType: 'visible' | 'silent') => {
    const newSection: FormFlowSection = {
      id: `section-${Date.now()}`,
      name: sectionType === 'visible' ? 'New Section' : 'Silent Verification',
      description: sectionType === 'visible'
        ? 'Enter your information'
        : 'Automatic verification step',
      order: formFlow.sections.length,
      sectionType,
      trigger: {
        type: formFlow.sections.length === 0 ? 'initial' : 'on_workflow_result',
        sourceSectionId: formFlow.sections.length > 0
          ? formFlow.sections[formFlow.sections.length - 1].id
          : undefined,
        workflowResult: 'verified',
      },
      fields: [],
      branches: {
        onVerified: { type: 'success' },
        onDenied: { type: 'failure' },
        onReview: { type: 'pending' },
        onError: { type: 'failure' },
      },
    };

    onUpdate({
      sections: [...formFlow.sections, newSection],
    });

    // Select the new section
    setSelectedSectionId(newSection.id);
  }, [formFlow.sections, onUpdate]);

  // Update a section
  const handleUpdateSection = useCallback((sectionId: string, updates: Partial<FormFlowSection>) => {
    const newSections = formFlow.sections.map((section) => {
      if (section.id === sectionId) {
        return { ...section, ...updates };
      }
      return section;
    });

    onUpdate({ sections: newSections });
  }, [formFlow.sections, onUpdate]);

  // Delete a section
  const handleDeleteSection = useCallback((sectionId: string) => {
    const newSections = formFlow.sections.filter((s) => s.id !== sectionId);

    // Update any triggers that reference this section
    const updatedSections = newSections.map((section) => {
      if (section.trigger.sourceSectionId === sectionId) {
        return {
          ...section,
          trigger: {
            ...section.trigger,
            type: 'initial' as const,
            sourceSectionId: undefined,
            workflowResult: undefined,
          },
        };
      }
      // Update branches that reference this section
      const branches = section.branches;
      if (branches) {
        const newBranches = { ...branches };
        if (branches.onVerified?.sectionId === sectionId) {
          newBranches.onVerified = { type: 'success' };
        }
        if (branches.onDenied?.sectionId === sectionId) {
          newBranches.onDenied = { type: 'failure' };
        }
        if (branches.onReview?.sectionId === sectionId) {
          newBranches.onReview = { type: 'pending' };
        }
        if (branches.onError?.sectionId === sectionId) {
          newBranches.onError = { type: 'failure' };
        }
        return { ...section, branches: newBranches };
      }
      return section;
    });

    onUpdate({ sections: updatedSections });

    // Clear selection if deleted section was selected
    if (selectedSectionId === sectionId) {
      setSelectedSectionId(updatedSections[0]?.id || null);
    }
  }, [formFlow.sections, selectedSectionId, onUpdate]);

  // Reorder sections
  const handleReorderSections = useCallback((startIndex: number, endIndex: number) => {
    const newSections = [...formFlow.sections];
    const [removed] = newSections.splice(startIndex, 1);
    newSections.splice(endIndex, 0, removed);

    // Update order property
    const orderedSections = newSections.map((section, index) => ({
      ...section,
      order: index,
    }));

    onUpdate({ sections: orderedSections });
  }, [formFlow.sections, onUpdate]);

  // Add field to section
  const handleAddField = useCallback((sectionId: string, field: FormFlowField) => {
    const section = formFlow.sections.find((s) => s.id === sectionId);
    if (!section) return;

    handleUpdateSection(sectionId, {
      fields: [...section.fields, field],
    });
  }, [formFlow.sections, handleUpdateSection]);

  // Update field in section
  const handleUpdateField = useCallback((sectionId: string, fieldId: string, updates: Partial<FormFlowField>) => {
    const section = formFlow.sections.find((s) => s.id === sectionId);
    if (!section) return;

    const newFields = section.fields.map((field) => {
      if (field.id === fieldId) {
        return { ...field, ...updates };
      }
      return field;
    });

    handleUpdateSection(sectionId, { fields: newFields });
  }, [formFlow.sections, handleUpdateSection]);

  // Delete field from section
  const handleDeleteField = useCallback((sectionId: string, fieldId: string) => {
    const section = formFlow.sections.find((s) => s.id === sectionId);
    if (!section) return;

    const newFields = section.fields.filter((f) => f.id !== fieldId);
    handleUpdateSection(sectionId, { fields: newFields });
  }, [formFlow.sections, handleUpdateSection]);

  // Get workflows that are connected (have onComplete.workflowId set)
  const connectedWorkflows = formFlow.sections
    .filter((s) => s.onComplete?.workflowId)
    .map((s) => {
      const workflow = workflows.find((w) => w.id === s.onComplete?.workflowId);
      return workflow ? { sectionId: s.id, workflow } : null;
    })
    .filter(Boolean);

  // Update field mapping (used by MappingCanvas)
  const handleUpdateFieldMapping = useCallback((
    sectionId: string,
    fieldId: string,
    mapping: { sectionId: string; fieldPath: string } | null
  ) => {
    const section = formFlow.sections.find((s) => s.id === sectionId);
    if (!section) return;

    const newFields = section.fields.map((field) => {
      if (field.id === fieldId) {
        if (mapping) {
          return {
            ...field,
            source: {
              type: 'workflow_response' as const,
              sectionId: mapping.sectionId,
              fieldPath: mapping.fieldPath,
            },
          };
        } else {
          // Clear the mapping
          return {
            ...field,
            source: { type: 'user_input' as const },
          };
        }
      }
      return field;
    });

    handleUpdateSection(sectionId, { fields: newFields });
  }, [formFlow.sections, handleUpdateSection]);

  // Store test response for a section (called from SectionSettingsPanel)
  const handleStoreTestResponse = useCallback((sectionId: string, response: WorkflowTestResponse) => {
    setTestDataBySectionId(prev => ({
      ...prev,
      [sectionId]: response,
    }));
  }, []);

  // Check if we have any test data for showing the mapper button
  const hasTestData = Object.keys(testDataBySectionId).length > 0;

  // Pipeline handlers
  const handleUpdatePipelines = useCallback((pipelines: EnrichmentPipeline[]) => {
    onUpdate({ pipelines });
  }, [onUpdate]);

  // Decision rules handlers
  const handleUpdateDecisionRules = useCallback((decisionRules: DecisionRule[]) => {
    onUpdate({ decisionRules });
  }, [onUpdate]);

  // Conflict detection
  const warnings = (() => {
    const w: { type: 'warning' | 'info'; message: string; fix?: { tab: BuilderTab; label: string } }[] = [];
    const pipelineCount = formFlow.pipelines?.length || 0;
    const ruleCount = formFlow.decisionRules?.length || 0;
    const sectionsUsingPipeline = formFlow.sections.filter(s => s.onComplete?.type === 'run_pipeline');
    const sectionsWithNoAction = formFlow.sections.filter(s => !s.onComplete?.type);
    const anyVerification = formFlow.sections.some(s =>
      s.onComplete?.type === 'trigger_workflow' || s.onComplete?.type === 'run_pipeline' || s.onComplete?.type === 'evaluate_rules'
    );

    // Pipelines exist but no section references them and no auto-execute path
    if (pipelineCount > 0 && sectionsUsingPipeline.length === 0 && sectionsWithNoAction.length === 0) {
      w.push({
        type: 'warning',
        message: `${pipelineCount} pipeline(s) configured but no section triggers them.`,
        fix: { tab: 'sections', label: 'Set a section action to "Run Pipeline"' },
      });
    }

    // Decision rules exist but no pipelines
    if (ruleCount > 0 && pipelineCount === 0) {
      w.push({
        type: 'warning',
        message: 'Decision rules configured but no pipelines to provide data.',
        fix: { tab: 'pipelines', label: 'Create a pipeline' },
      });
    }

    // Pipelines exist but no decision rules
    if (pipelineCount > 0 && ruleCount === 0) {
      w.push({
        type: 'info',
        message: 'Pipelines configured but no decision rules. Pipeline post-rules or auto-routing will be used.',
        fix: { tab: 'rules', label: 'Add decision rules' },
      });
    }

    // Section references non-existent pipeline
    for (const s of formFlow.sections) {
      if (s.onComplete?.type === 'run_pipeline' && s.onComplete.pipelineId) {
        const exists = formFlow.pipelines?.some(p => p.id === s.onComplete!.pipelineId);
        if (!exists) {
          w.push({
            type: 'warning',
            message: `"${s.name}" references a pipeline that no longer exists.`,
            fix: { tab: 'sections', label: 'Fix section action' },
          });
        }
      }
    }

    // No verification configured at all
    if (formFlow.sections.length > 0 && !anyVerification && pipelineCount === 0) {
      w.push({
        type: 'info',
        message: 'No verification checks configured. Add a workflow or pipeline to verify submissions.',
      });
    }

    return w;
  })();

  // Tab content renderer
  const renderTabContent = () => {
    switch (activeTab) {
      case 'sections':
        return (
          <div className="flex flex-col lg:flex-row gap-4 h-full">
            {/* Left Panel - Add Sections */}
            <div className="lg:w-64 flex-shrink-0">
              <AddSectionPanel
                workflows={workflows}
                connectedWorkflows={connectedWorkflows.map((c) => c!.workflow)}
                onAddSection={handleAddSection}
              />
            </div>

            {/* Center - Flow Canvas */}
            <div className="flex-1 overflow-auto">
              <FlowCanvas
                sections={formFlow.sections}
                pipelines={formFlow.pipelines || []}
                decisionRules={formFlow.decisionRules || []}
                selectedSectionId={selectedSectionId}
                onSelectSection={setSelectedSectionId}
                onReorderSections={handleReorderSections}
                onDeleteSection={handleDeleteSection}
              />
            </div>

            {/* Right Panel - Section Settings */}
            <div className="lg:w-96 flex-shrink-0">
              <SectionSettingsPanel
                section={selectedSection}
                allSections={formFlow.sections}
                workflows={workflows}
                pipelines={formFlow.pipelines || []}
                decisionRules={formFlow.decisionRules || []}
                onUpdateSection={handleUpdateSection}
                onAddField={handleAddField}
                onUpdateField={handleUpdateField}
                onDeleteField={handleDeleteField}
                onClose={() => setSelectedSectionId(null)}
                onTestResponseCaptured={handleStoreTestResponse}
                onNavigateToTab={(tab) => setActiveTab(tab)}
              />
            </div>
          </div>
        );

      case 'pipelines':
        return providersLoading ? (
          <div className="h-full flex items-center justify-center text-slate-500">
            <svg className="animate-spin h-6 w-6 mr-2" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
            </svg>
            Loading providers...
          </div>
        ) : (
          <PipelineBuilder
            pipelines={formFlow.pipelines || []}
            sections={formFlow.sections}
            providers={providers}
            onUpdate={handleUpdatePipelines}
          />
        );

      case 'rules':
        return (
          <DecisionRulesBuilder
            rules={formFlow.decisionRules || []}
            sections={formFlow.sections}
            pipelines={formFlow.pipelines || []}
            providers={providers}
            onUpdate={handleUpdateDecisionRules}
          />
        );

      case 'flow':
        return (
          <div className="space-y-4">
            <UnifiedFlowDiagram
              sections={formFlow.sections}
              pipelines={formFlow.pipelines || []}
              decisionRules={formFlow.decisionRules || []}
              onSelectSection={(sectionId) => {
                setSelectedSectionId(sectionId);
                setActiveTab('sections');
              }}
              onSelectPipeline={() => setActiveTab('pipelines')}
              onSelectRule={() => setActiveTab('rules')}
              selectedItemId={selectedSectionId}
            />

            {/* Webhook callout */}
            <div className="flex items-center justify-between p-3 bg-purple-500/5 border border-purple-500/20 rounded-xl">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                <span className="text-sm text-slate-300">
                  Want to be notified when verifications complete?
                </span>
              </div>
              <Link
                href="/webhooks?setup=true&events=verification.completed,verification.approved,verification.denied"
                className="text-sm text-purple-400 hover:text-purple-300 transition-colors flex items-center gap-1"
              >
                Set up webhooks
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
              </Link>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  // Sections and flow tabs need a fixed viewport height for their canvases
  const needsFixedHeight = activeTab === 'sections' || activeTab === 'flow';

  return (
    <div className={`flex flex-col ${needsFixedHeight ? 'lg:h-[calc(100vh-180px)]' : ''} min-h-[500px]`}>
      {/* Tab Navigation */}
      <div className="flex border-b border-slate-700 mb-4 overflow-x-auto">
        <button
          onClick={() => setActiveTab('sections')}
          className={`px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === 'sections'
              ? 'text-blue-400 border-b-2 border-blue-400'
              : 'text-slate-400 hover:text-slate-300'
          }`}
        >
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
            Sections
            <span className="text-xs bg-slate-700 px-1.5 py-0.5 rounded">
              {formFlow.sections.length}
            </span>
          </span>
        </button>
        <button
          onClick={() => setActiveTab('pipelines')}
          className={`px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === 'pipelines'
              ? 'text-purple-400 border-b-2 border-purple-400'
              : 'text-slate-400 hover:text-slate-300'
          }`}
        >
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
            Pipelines
            <span className="text-xs bg-slate-700 px-1.5 py-0.5 rounded">
              {formFlow.pipelines?.length || 0}
            </span>
            {(formFlow.pipelines?.length || 0) > 0 && (formFlow.decisionRules?.length || 0) === 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" title="No decision rules configured" />
            )}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('rules')}
          className={`px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === 'rules'
              ? 'text-amber-400 border-b-2 border-amber-400'
              : 'text-slate-400 hover:text-slate-300'
          }`}
        >
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            Decision Rules
            <span className="text-xs bg-slate-700 px-1.5 py-0.5 rounded">
              {formFlow.decisionRules?.length || 0}
            </span>
            {(formFlow.decisionRules?.length || 0) > 0 && (formFlow.pipelines?.length || 0) === 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" title="No pipelines configured" />
            )}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('flow')}
          className={`px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === 'flow'
              ? 'text-emerald-400 border-b-2 border-emerald-400'
              : 'text-slate-400 hover:text-slate-300'
          }`}
        >
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7" />
            </svg>
            Unified Flow
          </span>
        </button>
      </div>

      {/* Warnings Banner */}
      {warnings.length > 0 && (
        <div className="mb-3 space-y-1.5">
          {warnings.map((warning, idx) => (
            <div
              key={idx}
              className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs ${
                warning.type === 'warning'
                  ? 'bg-amber-500/10 border border-amber-500/20 text-amber-300'
                  : 'bg-blue-500/10 border border-blue-500/20 text-blue-300'
              }`}
            >
              <div className="flex items-center gap-2">
                <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  {warning.type === 'warning' ? (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  )}
                </svg>
                <span>{warning.message}</span>
              </div>
              {warning.fix && (
                <button
                  onClick={() => setActiveTab(warning.fix!.tab)}
                  className={`ml-2 flex-shrink-0 text-xs underline ${
                    warning.type === 'warning'
                      ? 'text-amber-400 hover:text-amber-300'
                      : 'text-blue-400 hover:text-blue-300'
                  }`}
                >
                  {warning.fix.label} →
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Tab Content */}
      <div className={`flex-1 ${needsFixedHeight ? 'lg:overflow-hidden lg:min-h-0' : ''}`}>
        {renderTabContent()}
      </div>

      {/* Visual Field Mapper Button (floating) - only show on sections tab */}
      {activeTab === 'sections' && hasTestData && (
        <button
          onClick={() => setIsMappingCanvasOpen(true)}
          className="fixed bottom-6 right-6 px-4 py-3 bg-purple-600 hover:bg-purple-500 text-white rounded-xl shadow-lg shadow-purple-500/25 transition-all duration-200 flex items-center gap-2 z-40"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
          <span className="font-medium">Visual Mapper</span>
          <span className="text-xs bg-purple-500 px-1.5 py-0.5 rounded">
            {Object.keys(testDataBySectionId).length}
          </span>
        </button>
      )}

      {/* Visual Field Mapper Canvas */}
      <MappingCanvas
        isOpen={isMappingCanvasOpen}
        onClose={() => setIsMappingCanvasOpen(false)}
        sections={formFlow.sections}
        testDataBySectionId={testDataBySectionId}
        onUpdateFieldMapping={handleUpdateFieldMapping}
      />
    </div>
  );
}
