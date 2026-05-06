'use client';

import { FormFlowSection, EnrichmentPipeline, DecisionRule } from '@/lib/api';
import { SectionNode } from './SectionNode';

interface FlowCanvasProps {
  sections: FormFlowSection[];
  pipelines: EnrichmentPipeline[];
  decisionRules: DecisionRule[];
  selectedSectionId: string | null;
  onSelectSection: (sectionId: string | null) => void;
  onReorderSections: (startIndex: number, endIndex: number) => void;
  onDeleteSection: (sectionId: string) => void;
}

/**
 * FlowCanvas - Visual canvas showing sections and their connections
 *
 * Displays sections in a vertical flow with branch indicators showing
 * where each workflow result leads (verified, denied, review, error).
 */
export function FlowCanvas({
  sections,
  pipelines,
  decisionRules,
  selectedSectionId,
  onSelectSection,
  onReorderSections,
  onDeleteSection,
}: FlowCanvasProps) {
  // Sort sections by order
  const sortedSections = [...sections].sort((a, b) => a.order - b.order);

  // Find section name by id
  const getSectionName = (sectionId: string): string => {
    const section = sections.find((s) => s.id === sectionId);
    return section?.name || 'Unknown Section';
  };

  // Get branch target label
  const getBranchTargetLabel = (target: { type: string; sectionId?: string }): string => {
    switch (target.type) {
      case 'success':
        return 'Success';
      case 'failure':
        return 'Failure';
      case 'pending':
        return 'Pending Review';
      case 'case':
        return 'Create Case';
      case 'section':
        return target.sectionId ? getSectionName(target.sectionId) : 'Next Section';
      default:
        return target.type;
    }
  };

  if (sections.length === 0) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-slate-800/50 flex items-center justify-center">
            <svg className="w-8 h-8 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
            </svg>
          </div>
          <p className="text-slate-400 text-sm">No sections yet</p>
          <p className="text-slate-500 text-xs mt-1">Add a section from the panel on the left</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4">
      {/* Canvas Header */}
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider">
          Flow Structure
        </h3>
        <span className="text-xs text-slate-500">
          {sections.length} section{sections.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Sections */}
      <div className="space-y-6">
        {sortedSections.map((section, index) => (
          <div key={section.id} className="relative">
            {/* Connection Line from Previous Section */}
            {index > 0 && (
              <div className="absolute -top-6 left-8 w-0.5 h-6 bg-slate-700" />
            )}

            {/* Section Node */}
            <SectionNode
              section={section}
              index={index}
              isSelected={selectedSectionId === section.id}
              pipelines={pipelines}
              decisionRules={decisionRules}
              onSelect={() => onSelectSection(section.id)}
              onDelete={() => onDeleteSection(section.id)}
              getSectionName={getSectionName}
              getBranchTargetLabel={getBranchTargetLabel}
            />

            {/* Branch Lines */}
            {section.branches && section.onComplete?.type === 'trigger_workflow' && (
              <div className="ml-12 mt-3 space-y-2">
                {/* Verified Branch */}
                {section.branches.onVerified && (
                  <div className="flex items-center gap-2 text-xs">
                    <div className="w-4 h-0.5 bg-green-500/50" />
                    <span className="px-2 py-0.5 rounded bg-green-500/20 text-green-400">
                      Verified
                    </span>
                    <svg className="w-3 h-3 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                    <span className="text-slate-400">
                      {getBranchTargetLabel(section.branches.onVerified)}
                    </span>
                  </div>
                )}

                {/* Denied Branch */}
                {section.branches.onDenied && (
                  <div className="flex items-center gap-2 text-xs">
                    <div className="w-4 h-0.5 bg-red-500/50" />
                    <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-400">
                      Denied
                    </span>
                    <svg className="w-3 h-3 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                    <span className="text-slate-400">
                      {getBranchTargetLabel(section.branches.onDenied)}
                    </span>
                  </div>
                )}

                {/* Review Branch */}
                {section.branches.onReview && (
                  <div className="flex items-center gap-2 text-xs">
                    <div className="w-4 h-0.5 bg-amber-500/50" />
                    <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-400">
                      Review
                    </span>
                    <svg className="w-3 h-3 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                    <span className="text-slate-400">
                      {getBranchTargetLabel(section.branches.onReview)}
                    </span>
                  </div>
                )}

                {/* Error Branch */}
                {section.branches.onError && (
                  <div className="flex items-center gap-2 text-xs">
                    <div className="w-4 h-0.5 bg-slate-500/50" />
                    <span className="px-2 py-0.5 rounded bg-slate-500/20 text-slate-400">
                      Error
                    </span>
                    <svg className="w-3 h-3 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                    <span className="text-slate-400">
                      {getBranchTargetLabel(section.branches.onError)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Pipeline/Rule outcome branches */}
            {section.branches && (section.onComplete?.type === 'run_pipeline' || section.onComplete?.type === 'evaluate_rules') && (
              <div className="ml-12 mt-3 space-y-2">
                {section.branches.onVerified && (
                  <div className="flex items-center gap-2 text-xs">
                    <div className="w-4 h-0.5 bg-green-500/50" />
                    <span className="px-2 py-0.5 rounded bg-green-500/20 text-green-400">
                      Approve
                    </span>
                    <svg className="w-3 h-3 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                    <span className="text-slate-400">
                      {getBranchTargetLabel(section.branches.onVerified)}
                    </span>
                  </div>
                )}
                {section.branches.onDenied && (
                  <div className="flex items-center gap-2 text-xs">
                    <div className="w-4 h-0.5 bg-red-500/50" />
                    <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-400">
                      Deny
                    </span>
                    <svg className="w-3 h-3 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                    <span className="text-slate-400">
                      {getBranchTargetLabel(section.branches.onDenied)}
                    </span>
                  </div>
                )}
                {section.branches.onReview && (
                  <div className="flex items-center gap-2 text-xs">
                    <div className="w-4 h-0.5 bg-amber-500/50" />
                    <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-400">
                      Review
                    </span>
                    <svg className="w-3 h-3 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                    <span className="text-slate-400">
                      {getBranchTargetLabel(section.branches.onReview)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Terminal States for non-workflow sections */}
            {section.onComplete?.type === 'show_success' && (
              <div className="ml-12 mt-3 flex items-center gap-2 text-xs">
                <div className="w-4 h-0.5 bg-green-500/50" />
                <span className="px-2 py-0.5 rounded bg-green-500/20 text-green-400">
                  Show Success
                </span>
              </div>
            )}
            {section.onComplete?.type === 'show_failure' && (
              <div className="ml-12 mt-3 flex items-center gap-2 text-xs">
                <div className="w-4 h-0.5 bg-red-500/50" />
                <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-400">
                  Show Failure
                </span>
              </div>
            )}
            {section.onComplete?.type === 'create_case' && (
              <div className="ml-12 mt-3 flex items-center gap-2 text-xs">
                <div className="w-4 h-0.5 bg-purple-500/50" />
                <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-400">
                  Create Case
                </span>
              </div>
            )}
            {section.onComplete?.type === 'goto_section' && section.onComplete.sectionId && (
              <div className="ml-12 mt-3 flex items-center gap-2 text-xs">
                <div className="w-4 h-0.5 bg-slate-500/50" />
                <span className="px-2 py-0.5 rounded bg-slate-500/20 text-slate-400">
                  Go to
                </span>
                <svg className="w-3 h-3 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
                <span className="text-slate-400">
                  {getSectionName(section.onComplete.sectionId)}
                </span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
