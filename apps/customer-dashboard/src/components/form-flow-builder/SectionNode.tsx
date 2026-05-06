'use client';

import { useState } from 'react';
import { FormFlowSection, EnrichmentPipeline, DecisionRule } from '@/lib/api';
import { ConfirmModal } from '@/components/ui/ConfirmModal';

interface SectionNodeProps {
  section: FormFlowSection;
  index: number;
  isSelected: boolean;
  pipelines: EnrichmentPipeline[];
  decisionRules: DecisionRule[];
  onSelect: () => void;
  onDelete: () => void;
  getSectionName: (sectionId: string) => string;
  getBranchTargetLabel: (target: { type: string; sectionId?: string }) => string;
}

/**
 * SectionNode - Individual section card in the flow canvas
 */
export function SectionNode({
  section,
  index,
  isSelected,
  pipelines,
  decisionRules,
  onSelect,
  onDelete,
  getSectionName,
}: SectionNodeProps) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Get trigger description
  const getTriggerDescription = (): string => {
    switch (section.trigger.type) {
      case 'initial':
        return 'Starts the flow';
      case 'on_workflow_result':
        const sourceSection = section.trigger.sourceSectionId
          ? getSectionName(section.trigger.sourceSectionId)
          : 'previous section';
        const result = section.trigger.workflowResult || 'any result';
        return `When "${sourceSection}" returns "${result}"`;
      case 'manual':
        return 'Manual trigger';
      default:
        return section.trigger.type;
    }
  };

  // Get section type badge
  const getSectionTypeBadge = () => {
    if (section.sectionType === 'silent') {
      return (
        <span className="px-2 py-0.5 text-xs rounded bg-slate-600/50 text-slate-300">
          Silent
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 text-xs rounded bg-purple-500/20 text-purple-300">
        Visible
      </span>
    );
  };

  // Get on complete description and styling
  const getOnCompleteInfo = (): { label: string; color: string; icon: string } | null => {
    const type = section.onComplete?.type;

    if (!type) {
      // Auto-execute fallback: pipelines exist but no explicit onComplete
      if (pipelines.length > 0) {
        return {
          label: `Auto-executes ${pipelines.length} pipeline(s)`,
          color: 'text-amber-400',
          icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z',
        };
      }
      return null;
    }

    switch (type) {
      case 'trigger_workflow':
        return {
          label: section.onComplete?.workflowId ? 'Triggers workflow' : 'No workflow selected',
          color: section.onComplete?.workflowId ? 'text-purple-400' : 'text-slate-500',
          icon: 'M13 10V3L4 14h7v7l9-11h-7z',
        };
      case 'run_pipeline': {
        const pipeline = pipelines.find(p => p.id === section.onComplete?.pipelineId);
        return {
          label: pipeline ? `Pipeline: ${pipeline.name}` : 'No pipeline selected',
          color: pipeline ? 'text-blue-400' : 'text-slate-500',
          icon: 'M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1',
        };
      }
      case 'evaluate_rules':
        return {
          label: `Evaluates ${decisionRules.length} rule(s)`,
          color: decisionRules.length > 0 ? 'text-amber-400' : 'text-slate-500',
          icon: 'M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3',
        };
      case 'goto_section': {
        const targetName = section.onComplete?.sectionId
          ? getSectionName(section.onComplete.sectionId)
          : 'not set';
        return {
          label: `Goes to: ${targetName}`,
          color: section.onComplete?.sectionId ? 'text-slate-300' : 'text-slate-500',
          icon: 'M17 8l4 4m0 0l-4 4m4-4H3',
        };
      }
      case 'create_case':
        return {
          label: 'Creates review case',
          color: 'text-amber-400',
          icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
        };
      case 'show_success':
        return {
          label: 'Shows success message',
          color: 'text-green-400',
          icon: 'M5 13l4 4L19 7',
        };
      case 'show_failure':
        return {
          label: 'Shows failure message',
          color: 'text-red-400',
          icon: 'M6 18L18 6M6 6l12 12',
        };
      default:
        return {
          label: type,
          color: 'text-slate-400',
          icon: 'M9 5l7 7-7 7',
        };
    }
  };

  // Get verification type badge
  const getVerificationBadge = () => {
    const type = section.onComplete?.type;

    if (!type && pipelines.length > 0) {
      return (
        <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-amber-500/15 text-amber-400 border border-amber-500/20">
          Auto-verify
        </span>
      );
    }

    switch (type) {
      case 'trigger_workflow':
        return (
          <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-purple-500/15 text-purple-400 border border-purple-500/20">
            Workflow
          </span>
        );
      case 'run_pipeline':
        return (
          <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-blue-500/15 text-blue-400 border border-blue-500/20">
            Pipeline
          </span>
        );
      case 'evaluate_rules':
        return (
          <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-amber-500/15 text-amber-400 border border-amber-500/20">
            Rules
          </span>
        );
      default:
        return null;
    }
  };

  const onCompleteInfo = getOnCompleteInfo();

  return (
    <div
      onClick={onSelect}
      className={`
        relative p-4 rounded-lg border-2 cursor-pointer transition-all
        ${isSelected
          ? 'border-purple-500 bg-purple-500/10'
          : 'border-slate-700 bg-slate-800/50 hover:border-slate-600 hover:bg-slate-800'
        }
      `}
    >
      {/* Section Number */}
      <div className="absolute -left-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-slate-700 border-2 border-slate-600 flex items-center justify-center">
        <span className="text-xs text-slate-300 font-medium">{index + 1}</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between ml-4">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <h4 className="text-sm font-medium text-slate-100">{section.name || (section as any).title || 'Unnamed Section'}</h4>
            {getSectionTypeBadge()}
            {getVerificationBadge()}
          </div>
          {section.description && (
            <p className="text-xs text-slate-500 truncate max-w-[300px]">
              {section.description}
            </p>
          )}
        </div>

        {/* Delete Button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            setShowDeleteConfirm(true);
          }}
          className="p-1 text-slate-500 hover:text-red-400 transition-colors"
          title="Delete section"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </div>

      {/* Details */}
      <div className="mt-3 ml-4 space-y-2">
        {/* Trigger */}
        <div className="flex items-center gap-2 text-xs">
          <svg className="w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
          <span className="text-slate-400">{getTriggerDescription()}</span>
        </div>

        {/* Fields Count */}
        <div className="flex items-center gap-2 text-xs">
          <svg className="w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
          </svg>
          <span className="text-slate-400">
            {(section.fields || []).length} field{(section.fields || []).length !== 1 ? 's' : ''}
            {section.sectionType === 'silent' && (section.fields || []).length > 0 && (
              <span className="text-slate-500"> (hidden)</span>
            )}
          </span>
        </div>

        {/* On Complete */}
        {onCompleteInfo && (
          <div className="flex items-center gap-2 text-xs">
            <svg className={`w-3.5 h-3.5 ${onCompleteInfo.color}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={onCompleteInfo.icon} />
            </svg>
            <span className={onCompleteInfo.color}>
              {onCompleteInfo.label}
            </span>
          </div>
        )}
      </div>

      {/* Selected Indicator */}
      {isSelected && (
        <div className="absolute right-3 top-3">
          <div className="w-2 h-2 rounded-full bg-purple-500" />
        </div>
      )}

      <ConfirmModal
        open={showDeleteConfirm}
        title="Delete Section"
        message={`Delete section "${section.name || (section as any).title || 'Unnamed Section'}"?`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => {
          onDelete();
          setShowDeleteConfirm(false);
        }}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </div>
  );
}
