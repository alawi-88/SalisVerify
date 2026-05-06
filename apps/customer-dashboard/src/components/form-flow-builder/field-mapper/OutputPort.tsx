'use client';

import { useRef, useEffect } from 'react';
import { SchemaNode, getTypeColor, formatSampleValue } from '../utils/schema-utils';

interface OutputPortProps {
  node: SchemaNode;
  sectionId: string;
  sectionName: string;
  isConnected?: boolean;
  onDragStart: (data: { sectionId: string; path: string; node: SchemaNode }) => void;
  onDragEnd: () => void;
  onPortPositionChange?: (path: string, position: { x: number; y: number }) => void;
  positionUpdateTrigger?: number;
}

/**
 * OutputPort - Draggable workflow response field
 *
 * Represents a field from a workflow response that can be dragged
 * to connect with a form input field.
 */
export function OutputPort({
  node,
  sectionId,
  sectionName,
  isConnected = false,
  onDragStart,
  onDragEnd,
  onPortPositionChange,
  positionUpdateTrigger,
}: OutputPortProps) {
  const portRef = useRef<HTMLDivElement>(null);

  // Report position function
  const reportPosition = () => {
    if (portRef.current && onPortPositionChange) {
      const rect = portRef.current.getBoundingClientRect();
      onPortPositionChange(node.path, {
        x: rect.right,
        y: rect.top + rect.height / 2,
      });
    }
  };

  // Report position on mount and when trigger changes
  useEffect(() => {
    reportPosition();
  }, [positionUpdateTrigger, node.path]);

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData('application/json', JSON.stringify({
      type: 'workflow_field',
      sectionId,
      path: node.path,
      sampleValue: node.value,
      fieldType: node.type,
    }));
    e.dataTransfer.effectAllowed = 'link';

    onDragStart({ sectionId, path: node.path, node });

    // Report position for connection line drawing
    reportPosition();
  };

  return (
    <div
      ref={portRef}
      draggable
      onDragStart={handleDragStart}
      onDragEnd={onDragEnd}
      className={`
        flex items-center gap-2 px-2 py-1.5 rounded-lg cursor-grab active:cursor-grabbing
        transition-all duration-200 group
        ${isConnected
          ? 'bg-purple-500/20 border border-purple-500/40'
          : 'bg-slate-800/50 border border-slate-700/50 hover:border-purple-500/30 hover:bg-slate-800'
        }
      `}
    >
      {/* Port indicator */}
      <div
        className={`
          w-3 h-3 rounded-full flex-shrink-0 transition-colors
          ${isConnected
            ? 'bg-purple-500 ring-2 ring-purple-500/30'
            : 'bg-slate-600 group-hover:bg-purple-400'
          }
        `}
      />

      {/* Field info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-slate-200 truncate">
            {node.key}
          </span>
          <span className={`text-[10px] ${getTypeColor(node.type)}`}>
            {node.type}
          </span>
        </div>
        {node.value !== null && node.value !== undefined && (
          <div className="text-[10px] text-slate-500 truncate">
            {formatSampleValue(node.value, 25)}
          </div>
        )}
      </div>

      {/* Drag handle */}
      <svg
        className="w-4 h-4 text-slate-500 group-hover:text-purple-400 transition-colors flex-shrink-0"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
      >
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
      </svg>
    </div>
  );
}

export default OutputPort;
