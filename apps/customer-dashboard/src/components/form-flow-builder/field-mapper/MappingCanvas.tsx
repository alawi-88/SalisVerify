'use client';

import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { FormFlowSection, FormFlowField } from '@/lib/api';
import { SchemaNode, buildSchemaTree, findLeafNodes, generateFieldPath, extractResponsePath } from '../utils/schema-utils';
import { WorkflowTestResponse } from './WorkflowTestDialog';
import { OutputPort } from './OutputPort';
import { InputPort } from './InputPort';
import { ConnectionLine } from './ConnectionLine';

interface FieldMapping {
  sourceSectionId: string;
  sourcePath: string;
  targetSectionId: string;
  targetFieldId: string;
  sampleValue?: unknown;
}

interface SectionTestData {
  sectionId: string;
  response: WorkflowTestResponse;
  schemaTree: SchemaNode[];
}

interface MappingCanvasProps {
  isOpen: boolean;
  onClose: () => void;
  sections: FormFlowSection[];
  testDataBySectionId: Record<string, WorkflowTestResponse>;
  onUpdateFieldMapping: (
    sectionId: string,
    fieldId: string,
    mapping: { sectionId: string; fieldPath: string } | null
  ) => void;
}

/**
 * MappingCanvas - Full-screen overlay for visual field mapping
 *
 * Features:
 * - Shows all sections as nodes with ports
 * - Workflow outputs displayed as draggable OutputPorts
 * - Form fields displayed as droppable InputPorts
 * - Visual connection lines between mapped fields
 * - Drag-and-drop to create mappings
 * - Click connections to delete them
 */
export function MappingCanvas({
  isOpen,
  onClose,
  sections,
  testDataBySectionId,
  onUpdateFieldMapping,
}: MappingCanvasProps) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const leftColumnRef = useRef<HTMLDivElement>(null);
  const rightColumnRef = useRef<HTMLDivElement>(null);

  // Track port positions for drawing connection lines
  const [outputPositions, setOutputPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [inputPositions, setInputPositions] = useState<Record<string, { x: number; y: number }>>({});

  // Trigger for position updates (incremented when positions need to be recalculated)
  const [positionUpdateTrigger, setPositionUpdateTrigger] = useState(0);

  // Track active drag
  const [activeDrag, setActiveDrag] = useState<{
    sectionId: string;
    path: string;
    node: SchemaNode;
  } | null>(null);

  // Track hovered connection
  const [hoveredConnection, setHoveredConnection] = useState<string | null>(null);

  // Build schema trees for each section with test data
  const sectionSchemas = useMemo(() => {
    const schemas: Record<string, SchemaNode[]> = {};
    for (const [sectionId, testData] of Object.entries(testDataBySectionId)) {
      const successStep = testData.steps.find(s => s.status === 'success');
      if (successStep?.response) {
        schemas[sectionId] = buildSchemaTree(successStep.response);
      }
    }
    return schemas;
  }, [testDataBySectionId]);

  // Build list of existing mappings from section field configurations
  const existingMappings = useMemo(() => {
    const mappings: FieldMapping[] = [];
    for (const section of sections) {
      for (const field of section.fields || []) {
        if (
          field.source?.type === 'workflow_response' &&
          field.source?.sectionId &&
          field.source?.fieldPath
        ) {
          mappings.push({
            sourceSectionId: field.source.sectionId,
            sourcePath: extractResponsePath(field.source.fieldPath),
            targetSectionId: section.id,
            targetFieldId: field.id,
          });
        }
      }
    }
    return mappings;
  }, [sections]);

  // Handle output port position update
  const handleOutputPositionChange = useCallback((path: string, position: { x: number; y: number }) => {
    setOutputPositions(prev => ({ ...prev, [path]: position }));
  }, []);

  // Handle input port position update
  const handleInputPositionChange = useCallback((fieldId: string, position: { x: number; y: number }) => {
    setInputPositions(prev => ({ ...prev, [fieldId]: position }));
  }, []);

  // Handle drag start
  const handleDragStart = useCallback((data: { sectionId: string; path: string; node: SchemaNode }) => {
    setActiveDrag(data);
  }, []);

  // Handle drag end
  const handleDragEnd = useCallback(() => {
    setActiveDrag(null);
  }, []);

  // Handle drop on input port
  const handleDrop = useCallback((
    targetSectionId: string,
    targetFieldId: string,
    data: { sourceSectionId: string; sourcePath: string; sampleValue: unknown }
  ) => {
    onUpdateFieldMapping(targetSectionId, targetFieldId, {
      sectionId: data.sourceSectionId,
      fieldPath: generateFieldPath(data.sourcePath),
    });
    setActiveDrag(null);
  }, [onUpdateFieldMapping]);

  // Handle disconnect
  const handleDisconnect = useCallback((sectionId: string, fieldId: string) => {
    onUpdateFieldMapping(sectionId, fieldId, null);
  }, [onUpdateFieldMapping]);

  // Calculate canvas dimensions
  const [canvasDimensions, setCanvasDimensions] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (canvasRef.current) {
      const updateDimensions = () => {
        const rect = canvasRef.current?.getBoundingClientRect();
        if (rect) {
          setCanvasDimensions({ width: rect.width, height: rect.height });
        }
      };
      updateDimensions();
      window.addEventListener('resize', updateDimensions);
      return () => window.removeEventListener('resize', updateDimensions);
    }
  }, [isOpen]);

  // Trigger position updates when canvas opens and after render
  useEffect(() => {
    if (isOpen) {
      // Initial trigger after DOM is rendered
      const timer1 = setTimeout(() => setPositionUpdateTrigger(prev => prev + 1), 100);
      // Second trigger to ensure all elements are properly positioned
      const timer2 = setTimeout(() => setPositionUpdateTrigger(prev => prev + 1), 300);
      return () => {
        clearTimeout(timer1);
        clearTimeout(timer2);
      };
    }
  }, [isOpen]);

  // Handle scroll events to update positions
  useEffect(() => {
    const handleScroll = () => {
      setPositionUpdateTrigger(prev => prev + 1);
    };

    const leftCol = leftColumnRef.current;
    const rightCol = rightColumnRef.current;

    // Add scroll listeners to scrollable containers
    if (leftCol) {
      const scrollable = leftCol.querySelector('[class*="overflow-y-auto"]');
      scrollable?.addEventListener('scroll', handleScroll);
    }
    if (rightCol) {
      const scrollable = rightCol.querySelector('[class*="overflow-y-auto"]');
      scrollable?.addEventListener('scroll', handleScroll);
    }

    return () => {
      if (leftCol) {
        const scrollable = leftCol.querySelector('[class*="overflow-y-auto"]');
        scrollable?.removeEventListener('scroll', handleScroll);
      }
      if (rightCol) {
        const scrollable = rightCol.querySelector('[class*="overflow-y-auto"]');
        scrollable?.removeEventListener('scroll', handleScroll);
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // Sections with outputs (have test data)
  const sourceSections = sections.filter(s => sectionSchemas[s.id]);

  // Sections with inputs (have fields that can be mapped)
  const targetSections = sections.filter(s =>
    (s.fields || []).some(f => f.source?.type === 'workflow_response' || f.source?.type === 'user_input')
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-sm">
      {/* Header */}
      <div className="h-14 px-6 flex items-center justify-between border-b border-slate-800">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold text-slate-100">Visual Field Mapper</h2>
          <span className="text-xs text-slate-500 px-2 py-1 bg-slate-800 rounded">
            {existingMappings.length} connection{existingMappings.length !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <div className="w-3 h-3 rounded-full bg-purple-500" />
            <span>Connected</span>
            <div className="w-3 h-3 rounded-full bg-slate-600 ml-2" />
            <span>Not connected</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-slate-100 hover:bg-slate-800 rounded-lg transition-colors"
          >
            Done
          </button>
        </div>
      </div>

      {/* Canvas */}
      <div
        ref={canvasRef}
        className="relative h-[calc(100vh-3.5rem)] overflow-auto"
      >
        {/* SVG layer for connection lines */}
        <svg
          ref={svgRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ zIndex: 1 }}
        >
          {/* Draw existing connections */}
          {existingMappings.map(mapping => {
            const startPos = outputPositions[mapping.sourcePath];
            const endPos = inputPositions[mapping.targetFieldId];
            if (!startPos || !endPos) return null;

            const connectionKey = `${mapping.sourceSectionId}-${mapping.sourcePath}-${mapping.targetFieldId}`;

            return (
              <ConnectionLine
                key={connectionKey}
                startX={startPos.x}
                startY={startPos.y}
                endX={endPos.x}
                endY={endPos.y}
                isActive={false}
                isHovered={hoveredConnection === connectionKey}
                onDelete={() => handleDisconnect(mapping.targetSectionId, mapping.targetFieldId)}
              />
            );
          })}
        </svg>

        {/* Sections grid */}
        <div className="p-8 grid grid-cols-2 gap-8" style={{ zIndex: 2, position: 'relative' }}>
          {/* Source Sections (workflow outputs) */}
          <div ref={leftColumnRef} className="space-y-6">
            <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider flex items-center gap-2">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
              Workflow Outputs
            </h3>

            {sourceSections.length === 0 ? (
              <div className="p-6 text-center bg-slate-900/50 border border-slate-800 rounded-xl">
                <p className="text-sm text-slate-500">No workflow test data available.</p>
                <p className="text-xs text-slate-600 mt-1">
                  Run "Test Workflow" on a section to capture response fields.
                </p>
              </div>
            ) : (
              sourceSections.map(section => (
                <div
                  key={section.id}
                  className="bg-slate-900/70 border border-slate-800 rounded-xl overflow-hidden"
                >
                  <div className="px-4 py-3 bg-slate-800/50 border-b border-slate-700">
                    <h4 className="text-sm font-medium text-slate-200">{section.name}</h4>
                    <p className="text-xs text-slate-500">
                      {findLeafNodes(sectionSchemas[section.id] || []).length} fields available
                    </p>
                  </div>
                  <div className="p-3 space-y-2 max-h-80 overflow-y-auto">
                    {findLeafNodes(sectionSchemas[section.id] || []).map(node => {
                      const isConnected = existingMappings.some(
                        m => m.sourceSectionId === section.id && m.sourcePath === node.path
                      );
                      return (
                        <OutputPort
                          key={node.path}
                          node={node}
                          sectionId={section.id}
                          sectionName={section.name}
                          isConnected={isConnected}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onPortPositionChange={handleOutputPositionChange}
                          positionUpdateTrigger={positionUpdateTrigger}
                        />
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Target Sections (form inputs) */}
          <div ref={rightColumnRef} className="space-y-6">
            <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider flex items-center gap-2">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              Form Inputs
            </h3>

            {targetSections.length === 0 ? (
              <div className="p-6 text-center bg-slate-900/50 border border-slate-800 rounded-xl">
                <p className="text-sm text-slate-500">No form fields available for mapping.</p>
              </div>
            ) : (
              targetSections.map(section => (
                <div
                  key={section.id}
                  className="bg-slate-900/70 border border-slate-800 rounded-xl overflow-hidden"
                >
                  <div className="px-4 py-3 bg-slate-800/50 border-b border-slate-700">
                    <h4 className="text-sm font-medium text-slate-200">{section.name}</h4>
                    <p className="text-xs text-slate-500">
                      {(section.fields || []).length} field{(section.fields || []).length !== 1 ? 's' : ''}
                    </p>
                  </div>
                  <div className="p-3 space-y-2 max-h-80 overflow-y-auto">
                    {(section.fields || []).map(field => {
                      const mapping = existingMappings.find(
                        m => m.targetSectionId === section.id && m.targetFieldId === field.id
                      );
                      const sourceSection = mapping
                        ? sections.find(s => s.id === mapping.sourceSectionId)
                        : null;

                      return (
                        <InputPort
                          key={field.id}
                          field={field}
                          sectionId={section.id}
                          sectionName={section.name}
                          isConnected={!!mapping}
                          connectedSource={
                            mapping
                              ? {
                                  sectionId: mapping.sourceSectionId,
                                  sectionName: sourceSection?.name || 'Unknown',
                                  fieldPath: mapping.sourcePath,
                                  sampleValue: mapping.sampleValue,
                                }
                              : undefined
                          }
                          onDrop={(data) =>
                            handleDrop(section.id, field.id, data)
                          }
                          onDisconnect={() =>
                            handleDisconnect(section.id, field.id)
                          }
                          onPortPositionChange={handleInputPositionChange}
                          positionUpdateTrigger={positionUpdateTrigger}
                        />
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Help text */}
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 px-4 py-2 bg-slate-800/90 border border-slate-700 rounded-lg">
          <p className="text-xs text-slate-400">
            Drag a field from <span className="text-purple-400">Workflow Outputs</span> to a{' '}
            <span className="text-slate-200">Form Input</span> to create a mapping
          </p>
        </div>
      </div>
    </div>
  );
}

export default MappingCanvas;
