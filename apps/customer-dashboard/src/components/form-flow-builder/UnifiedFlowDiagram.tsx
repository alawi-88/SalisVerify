'use client';

import { useMemo, useState } from 'react';
import {
  FormFlowSection,
  EnrichmentPipeline,
  DecisionRule,
} from '@/lib/api';

// ============================================================================
// Types
// ============================================================================

interface UnifiedFlowDiagramProps {
  sections: FormFlowSection[];
  pipelines: EnrichmentPipeline[];
  decisionRules: DecisionRule[];
  onSelectSection?: (sectionId: string) => void;
  onSelectPipeline?: (pipelineId: string) => void;
  onSelectRule?: (ruleId: string) => void;
  selectedItemId?: string | null;
}

type NodeType = 'section' | 'pipeline' | 'decision' | 'terminal';

interface FlowNode {
  id: string;
  type: NodeType;
  label: string;
  sublabel?: string;
  data: FormFlowSection | EnrichmentPipeline | DecisionRule | null;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

interface FlowEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  color: string;
  style: 'solid' | 'dashed';
}

// ============================================================================
// Constants
// ============================================================================

const NODE_WIDTH = 200;
const NODE_HEIGHT = 60;
const SECTION_HEIGHT = 80;
const PIPELINE_HEIGHT = 50;
const DECISION_HEIGHT = 50;
const TERMINAL_HEIGHT = 40;
const HORIZONTAL_SPACING = 80;
const VERTICAL_SPACING = 40;
const CANVAS_PADDING = 40;

const COLORS = {
  section: {
    visible: { bg: '#1e3a5f', border: '#3b82f6', text: '#93c5fd' },
    silent: { bg: '#3f3f46', border: '#71717a', text: '#a1a1aa' },
  },
  pipeline: { bg: '#3b1f5e', border: '#a855f7', text: '#d8b4fe' },
  decision: { bg: '#4a2c2a', border: '#f59e0b', text: '#fcd34d' },
  terminal: {
    success: { bg: '#14532d', border: '#22c55e', text: '#86efac' },
    failure: { bg: '#450a0a', border: '#ef4444', text: '#fca5a5' },
    review: { bg: '#451a03', border: '#f59e0b', text: '#fcd34d' },
  },
  edge: {
    default: '#64748b',
    verified: '#22c55e',
    denied: '#ef4444',
    review: '#f59e0b',
    error: '#71717a',
    pipeline: '#a855f7',
  },
};

// ============================================================================
// Helper Functions
// ============================================================================

function getSectionColor(section: FormFlowSection) {
  return section.sectionType === 'visible'
    ? COLORS.section.visible
    : COLORS.section.silent;
}

function getTerminalColor(type: string) {
  switch (type) {
    case 'show_success':
    case 'success':
      return COLORS.terminal.success;
    case 'show_failure':
    case 'failure':
      return COLORS.terminal.failure;
    case 'pending':
    case 'create_case':
    case 'review':
      return COLORS.terminal.review;
    default:
      return COLORS.terminal.review;
  }
}

// ============================================================================
// Component
// ============================================================================

export function UnifiedFlowDiagram({
  sections,
  pipelines,
  decisionRules,
  onSelectSection,
  onSelectPipeline,
  onSelectRule,
  selectedItemId,
}: UnifiedFlowDiagramProps) {
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  // Build the flow graph
  const { nodes, edges, canvasSize } = useMemo(() => {
    const nodes: FlowNode[] = [];
    const edges: FlowEdge[] = [];
    let currentY = CANVAS_PADDING;
    let maxX = NODE_WIDTH + CANVAS_PADDING * 2;

    // Sort sections by order
    const sortedSections = [...sections].sort((a, b) => a.order - b.order);

    // Track terminal nodes to avoid duplicates
    const terminalNodes = new Map<string, FlowNode>();

    // Create section nodes
    sortedSections.forEach((section, index) => {
      // Build sublabel based on verification type
      const getVerificationSublabel = () => {
        const type = section.onComplete?.type;
        if (!type && pipelines.length > 0) return 'Auto-verify';
        switch (type) {
          case 'trigger_workflow': return 'Workflow';
          case 'run_pipeline': return 'Pipeline';
          case 'evaluate_rules': return 'Rules';
          case 'goto_section': return 'Navigation';
          case 'create_case': return 'Review';
          case 'show_success': return 'Success';
          case 'show_failure': return 'Failure';
          default: return section.sectionType === 'visible' ? 'Visible' : 'Silent';
        }
      };

      const sectionNode: FlowNode = {
        id: section.id,
        type: 'section',
        label: section.name,
        sublabel: getVerificationSublabel(),
        data: section,
        x: CANVAS_PADDING,
        y: currentY,
        width: NODE_WIDTH,
        height: SECTION_HEIGHT,
        color: getSectionColor(section).border,
      };
      nodes.push(sectionNode);

      // Check if this section explicitly runs a pipeline
      const explicitPipeline = section.onComplete?.type === 'run_pipeline' && section.onComplete.pipelineId
        ? pipelines.find(p => p.id === section.onComplete!.pipelineId)
        : null;

      // Also check legacy triggerAfterSections
      const legacyPipeline = !explicitPipeline
        ? pipelines.find((p) => p.triggerAfterSections.includes(section.id))
        : null;

      // Auto-execute: no onComplete but pipelines exist
      const isAutoExecute = !section.onComplete?.type && pipelines.length > 0;

      const triggeredPipeline = explicitPipeline || legacyPipeline;

      if (triggeredPipeline) {
        // Add pipeline node to the right of section
        const pipelineNode: FlowNode = {
          id: `${triggeredPipeline.id}-${section.id}`,
          type: 'pipeline',
          label: triggeredPipeline.name,
          sublabel: `${triggeredPipeline.enrichments.length} enrichment${triggeredPipeline.enrichments.length !== 1 ? 's' : ''}`,
          data: triggeredPipeline,
          x: CANVAS_PADDING + NODE_WIDTH + HORIZONTAL_SPACING,
          y: currentY + (SECTION_HEIGHT - PIPELINE_HEIGHT) / 2,
          width: NODE_WIDTH,
          height: PIPELINE_HEIGHT,
          color: COLORS.pipeline.border,
        };
        nodes.push(pipelineNode);
        maxX = Math.max(maxX, pipelineNode.x + NODE_WIDTH + CANVAS_PADDING);

        // Edge from section to pipeline
        edges.push({
          id: `${section.id}-to-${triggeredPipeline.id}`,
          from: section.id,
          to: pipelineNode.id,
          label: explicitPipeline ? 'runs' : 'triggers',
          color: COLORS.edge.pipeline,
          style: explicitPipeline ? 'solid' : 'dashed',
        });

        // If decision rules exist, show decision rules node after pipeline
        if (decisionRules.length > 0) {
          const decisionNodeId = `decision-rules-${section.id}`;
          const decisionY = currentY + SECTION_HEIGHT + VERTICAL_SPACING;
          const decisionNode: FlowNode = {
            id: decisionNodeId,
            type: 'decision',
            label: 'Decision Rules',
            sublabel: `${decisionRules.length} rule${decisionRules.length !== 1 ? 's' : ''}`,
            data: decisionRules[0],
            x: CANVAS_PADDING + NODE_WIDTH + HORIZONTAL_SPACING,
            y: decisionY,
            width: NODE_WIDTH,
            height: DECISION_HEIGHT,
            color: COLORS.decision.border,
          };
          nodes.push(decisionNode);

          edges.push({
            id: `${pipelineNode.id}-to-decision-${section.id}`,
            from: pipelineNode.id,
            to: decisionNodeId,
            color: COLORS.edge.default,
            style: 'solid',
          });

          // Add terminal nodes for decision outcomes
          const outcomeTypes = ['approve', 'deny', 'review'] as const;
          const outcomeY = decisionY + DECISION_HEIGHT + VERTICAL_SPACING;

          outcomeTypes.forEach((outcome, idx) => {
            const hasRule = decisionRules.some((r) => r.action.type === outcome);
            if (!hasRule && outcome !== 'approve') return;

            const terminalId = `terminal-${outcome}-${section.id}`;
            const terminalNode: FlowNode = {
              id: terminalId,
              type: 'terminal',
              label: outcome.charAt(0).toUpperCase() + outcome.slice(1),
              data: null,
              x: CANVAS_PADDING + (idx * (NODE_WIDTH / 2 + 20)),
              y: outcomeY,
              width: NODE_WIDTH / 2,
              height: TERMINAL_HEIGHT,
              color: getTerminalColor(outcome).border,
            };

            if (!terminalNodes.has(terminalId)) {
              nodes.push(terminalNode);
              terminalNodes.set(terminalId, terminalNode);
            }

            const edgeColor =
              outcome === 'approve'
                ? COLORS.edge.verified
                : outcome === 'deny'
                ? COLORS.edge.denied
                : COLORS.edge.review;

            edges.push({
              id: `decision-${section.id}-to-${terminalId}`,
              from: decisionNodeId,
              to: terminalId,
              label: outcome,
              color: edgeColor,
              style: 'solid',
            });
          });

          currentY = outcomeY + TERMINAL_HEIGHT + VERTICAL_SPACING;
        }
      } else if (isAutoExecute) {
        // Show a subtle auto-execute indicator
        const autoNode: FlowNode = {
          id: `auto-exec-${section.id}`,
          type: 'pipeline',
          label: 'Auto-execute',
          sublabel: `${pipelines.length} pipeline(s)`,
          data: pipelines[0],
          x: CANVAS_PADDING + NODE_WIDTH + HORIZONTAL_SPACING,
          y: currentY + (SECTION_HEIGHT - PIPELINE_HEIGHT) / 2,
          width: NODE_WIDTH,
          height: PIPELINE_HEIGHT,
          color: COLORS.edge.review,
        };
        nodes.push(autoNode);
        maxX = Math.max(maxX, autoNode.x + NODE_WIDTH + CANVAS_PADDING);

        edges.push({
          id: `${section.id}-to-auto`,
          from: section.id,
          to: autoNode.id,
          label: 'auto',
          color: COLORS.edge.review,
          style: 'dashed',
        });
      }

      // Handle workflow branches from section
      if (section.onComplete?.type === 'trigger_workflow' && section.branches) {
        const branchY = currentY + SECTION_HEIGHT + VERTICAL_SPACING / 2;
        const branches = [
          { key: 'onVerified', label: 'Verified', color: COLORS.edge.verified },
          { key: 'onDenied', label: 'Denied', color: COLORS.edge.denied },
          { key: 'onReview', label: 'Review', color: COLORS.edge.review },
          { key: 'onError', label: 'Error', color: COLORS.edge.error },
        ];

        branches.forEach((branch, idx) => {
          const branchTarget = section.branches?.[branch.key as keyof typeof section.branches];
          if (!branchTarget) return;

          if (branchTarget.type === 'section' && branchTarget.sectionId) {
            // Edge to another section (will be connected later)
            edges.push({
              id: `${section.id}-${branch.key}`,
              from: section.id,
              to: branchTarget.sectionId,
              label: branch.label,
              color: branch.color,
              style: 'solid',
            });
          } else if (['success', 'failure', 'pending', 'case'].includes(branchTarget.type)) {
            // Terminal node
            const terminalId = `terminal-${section.id}-${branch.key}`;
            if (!terminalNodes.has(terminalId)) {
              const terminalNode: FlowNode = {
                id: terminalId,
                type: 'terminal',
                label: branchTarget.type === 'case' ? 'Create Case' : branchTarget.type.charAt(0).toUpperCase() + branchTarget.type.slice(1),
                data: null,
                x: CANVAS_PADDING + NODE_WIDTH + HORIZONTAL_SPACING + (idx * 60),
                y: branchY,
                width: NODE_WIDTH / 2,
                height: TERMINAL_HEIGHT,
                color: getTerminalColor(branchTarget.type).border,
              };
              nodes.push(terminalNode);
              terminalNodes.set(terminalId, terminalNode);
            }

            edges.push({
              id: `${section.id}-${branch.key}`,
              from: section.id,
              to: terminalId,
              label: branch.label,
              color: branch.color,
              style: 'solid',
            });
          }
        });
      }

      // Move to next section position
      currentY += SECTION_HEIGHT + VERTICAL_SPACING;

      // Connect to next section if no special branches
      if (index < sortedSections.length - 1 && !section.branches) {
        edges.push({
          id: `${section.id}-to-${sortedSections[index + 1].id}`,
          from: section.id,
          to: sortedSections[index + 1].id,
          color: COLORS.edge.default,
          style: 'solid',
        });
      }
    });

    // Calculate canvas size
    const canvasHeight = Math.max(currentY + CANVAS_PADDING, 400);
    const canvasWidth = Math.max(maxX, 500);

    return { nodes, edges, canvasSize: { width: canvasWidth, height: canvasHeight } };
  }, [sections, pipelines, decisionRules]);

  // Handle node click
  const handleNodeClick = (node: FlowNode) => {
    switch (node.type) {
      case 'section':
        onSelectSection?.(node.id);
        break;
      case 'pipeline':
        onSelectPipeline?.(node.id);
        break;
      case 'decision':
        onSelectRule?.(node.id);
        break;
    }
  };

  // Render edge path
  const renderEdge = (edge: FlowEdge) => {
    const fromNode = nodes.find((n) => n.id === edge.from);
    const toNode = nodes.find((n) => n.id === edge.to);
    if (!fromNode || !toNode) return null;

    // Calculate connection points
    const fromX = fromNode.x + fromNode.width;
    const fromY = fromNode.y + fromNode.height / 2;
    const toX = toNode.x;
    const toY = toNode.y + toNode.height / 2;

    // If nodes are vertically aligned, draw straight down
    if (Math.abs(fromNode.x - toNode.x) < 10) {
      const startX = fromNode.x + fromNode.width / 2;
      const startY = fromNode.y + fromNode.height;
      const endX = toNode.x + toNode.width / 2;
      const endY = toNode.y;

      return (
        <g key={edge.id}>
          <path
            d={`M ${startX} ${startY} L ${endX} ${endY}`}
            stroke={edge.color}
            strokeWidth={2}
            fill="none"
            strokeDasharray={edge.style === 'dashed' ? '5,5' : undefined}
            markerEnd="url(#arrowhead)"
          />
        </g>
      );
    }

    // Bezier curve for horizontal connections
    const midX = (fromX + toX) / 2;
    const path = `M ${fromX} ${fromY} C ${midX} ${fromY}, ${midX} ${toY}, ${toX} ${toY}`;

    return (
      <g key={edge.id}>
        <path
          d={path}
          stroke={edge.color}
          strokeWidth={2}
          fill="none"
          strokeDasharray={edge.style === 'dashed' ? '5,5' : undefined}
          markerEnd="url(#arrowhead)"
        />
        {edge.label && (
          <text
            x={midX}
            y={(fromY + toY) / 2 - 8}
            fill={edge.color}
            fontSize={10}
            textAnchor="middle"
            className="select-none"
          >
            {edge.label}
          </text>
        )}
      </g>
    );
  };

  // Render node
  const renderNode = (node: FlowNode) => {
    const isSelected = selectedItemId === node.id;
    const isHovered = hoveredNodeId === node.id;
    const isInteractive = node.type !== 'terminal';

    let bgColor, borderColor, textColor;
    switch (node.type) {
      case 'section':
        const sectionColors = getSectionColor(node.data as FormFlowSection);
        bgColor = sectionColors.bg;
        borderColor = sectionColors.border;
        textColor = sectionColors.text;
        break;
      case 'pipeline':
        bgColor = COLORS.pipeline.bg;
        borderColor = COLORS.pipeline.border;
        textColor = COLORS.pipeline.text;
        break;
      case 'decision':
        bgColor = COLORS.decision.bg;
        borderColor = COLORS.decision.border;
        textColor = COLORS.decision.text;
        break;
      case 'terminal':
        const terminalColor = getTerminalColor(node.label.toLowerCase());
        bgColor = terminalColor.bg;
        borderColor = terminalColor.border;
        textColor = terminalColor.text;
        break;
    }

    const borderRadius = node.type === 'decision' ? 8 : node.type === 'terminal' ? 20 : 6;

    return (
      <g
        key={node.id}
        transform={`translate(${node.x}, ${node.y})`}
        onClick={() => isInteractive && handleNodeClick(node)}
        onMouseEnter={() => setHoveredNodeId(node.id)}
        onMouseLeave={() => setHoveredNodeId(null)}
        style={{ cursor: isInteractive ? 'pointer' : 'default' }}
      >
        {/* Shadow */}
        <rect
          x={2}
          y={2}
          width={node.width}
          height={node.height}
          rx={borderRadius}
          fill="rgba(0,0,0,0.3)"
        />
        {/* Background */}
        <rect
          width={node.width}
          height={node.height}
          rx={borderRadius}
          fill={bgColor}
          stroke={borderColor}
          strokeWidth={isSelected ? 3 : isHovered ? 2 : 1.5}
          opacity={isHovered ? 1 : 0.95}
        />
        {/* Selection indicator */}
        {isSelected && (
          <rect
            x={-4}
            y={-4}
            width={node.width + 8}
            height={node.height + 8}
            rx={borderRadius + 2}
            fill="none"
            stroke="#a855f7"
            strokeWidth={2}
            strokeDasharray="4,4"
          />
        )}
        {/* Icon based on type */}
        <g transform={`translate(12, ${node.height / 2 - 8})`}>
          {node.type === 'section' && (
            <path
              d="M4 4h12v2H4zm0 4h12v2H4zm0 4h8v2H4z"
              fill={textColor}
              opacity={0.7}
            />
          )}
          {node.type === 'pipeline' && (
            <path
              d="M2 6h4v4H2zm6 0h4v4H8zm6 0h4v4h-4z"
              fill={textColor}
              opacity={0.7}
            />
          )}
          {node.type === 'decision' && (
            <path
              d="M8 2l6 6-6 6-6-6z"
              fill={textColor}
              opacity={0.7}
            />
          )}
          {node.type === 'terminal' && (
            <circle cx={8} cy={8} r={6} fill={textColor} opacity={0.7} />
          )}
        </g>
        {/* Label */}
        <text
          x={36}
          y={node.height / 2 - (node.sublabel ? 4 : 0)}
          fill={textColor}
          fontSize={12}
          fontWeight={500}
          dominantBaseline="middle"
          className="select-none"
        >
          {node.label.length > 18 ? node.label.slice(0, 18) + '...' : node.label}
        </text>
        {/* Sublabel */}
        {node.sublabel && (
          <text
            x={36}
            y={node.height / 2 + 12}
            fill={textColor}
            fontSize={10}
            opacity={0.7}
            dominantBaseline="middle"
            className="select-none"
          >
            {node.sublabel}
          </text>
        )}
      </g>
    );
  };

  if (sections.length === 0) {
    return (
      <div className="h-full flex items-center justify-center bg-slate-900/50 rounded-lg border border-slate-800">
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-slate-800/50 flex items-center justify-center">
            <svg className="w-8 h-8 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
            </svg>
          </div>
          <p className="text-slate-400 text-sm">No flow to display</p>
          <p className="text-slate-500 text-xs mt-1">Add sections to see the unified flow</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto bg-slate-900/30 rounded-lg border border-slate-800">
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-slate-900/90 backdrop-blur border-b border-slate-800">
        <div className="flex items-center gap-2">
          <svg className="w-4 h-4 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7" />
          </svg>
          <span className="text-sm font-medium text-slate-300">Unified Flow Diagram</span>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-blue-500/50 border border-blue-500"></span>
            Sections
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-purple-500/50 border border-purple-500"></span>
            Pipelines
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-amber-500/50 border border-amber-500"></span>
            Rules
          </span>
          <span className="border-l border-slate-700 h-4 mx-1" />
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 bg-green-500"></span>
            Approve
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 bg-red-500"></span>
            Deny
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 bg-amber-500"></span>
            Review
          </span>
        </div>
      </div>

      {/* SVG Canvas */}
      <svg
        width={canvasSize.width}
        height={canvasSize.height}
        className="min-w-full"
      >
        <defs>
          {/* Arrow marker */}
          <marker
            id="arrowhead"
            markerWidth="10"
            markerHeight="7"
            refX="9"
            refY="3.5"
            orient="auto"
          >
            <polygon points="0 0, 10 3.5, 0 7" fill="#64748b" />
          </marker>
        </defs>

        {/* Render edges first (behind nodes) */}
        <g className="edges">
          {edges.map(renderEdge)}
        </g>

        {/* Render nodes */}
        <g className="nodes">
          {nodes.map(renderNode)}
        </g>
      </svg>
    </div>
  );
}
