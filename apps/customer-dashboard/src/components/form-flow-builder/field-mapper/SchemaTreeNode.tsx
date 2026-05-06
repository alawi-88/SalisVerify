'use client';

import { useState } from 'react';
import { SchemaNode, formatSampleValue, getTypeColor } from '../utils/schema-utils';

interface SchemaTreeNodeProps {
  node: SchemaNode;
  depth: number;
  onSelect?: (node: SchemaNode) => void;
  selectedPath?: string;
  isDraggable?: boolean;
  onDragStart?: (node: SchemaNode) => void;
  onDragEnd?: () => void;
}

/**
 * SchemaTreeNode - Renders a single node in the schema tree
 *
 * Features:
 * - Expandable/collapsible for nested objects and arrays
 * - Shows type indicator with color coding
 * - Shows sample value for leaf nodes
 * - Supports selection and drag-and-drop
 */
export function SchemaTreeNode({
  node,
  depth,
  onSelect,
  selectedPath,
  isDraggable = false,
  onDragStart,
  onDragEnd,
}: SchemaTreeNodeProps) {
  const [isExpanded, setIsExpanded] = useState(depth < 1);
  const hasChildren = node.children && node.children.length > 0;
  const isSelected = selectedPath === node.path;
  const paddingLeft = depth * 16;

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (hasChildren) {
      setIsExpanded(!isExpanded);
    }
  };

  const handleSelect = () => {
    if (onSelect && node.isLeaf) {
      onSelect(node);
    }
  };

  const handleDragStart = (e: React.DragEvent) => {
    if (isDraggable && node.isLeaf && onDragStart) {
      e.dataTransfer.setData('text/plain', node.path);
      e.dataTransfer.effectAllowed = 'copy';
      onDragStart(node);
    }
  };

  const handleDragEnd = () => {
    if (onDragEnd) {
      onDragEnd();
    }
  };

  return (
    <div>
      <div
        className={`
          flex items-center gap-2 py-1.5 px-2 rounded transition-colors cursor-pointer
          ${isSelected ? 'bg-purple-500/20 border border-purple-500/30' : 'hover:bg-slate-800/50'}
          ${node.isLeaf && isDraggable ? 'cursor-grab active:cursor-grabbing' : ''}
        `}
        style={{ paddingLeft: `${paddingLeft + 8}px` }}
        onClick={handleSelect}
        draggable={isDraggable && node.isLeaf}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        {/* Expand/Collapse Toggle */}
        <button
          onClick={handleToggle}
          className={`w-4 h-4 flex items-center justify-center text-slate-500 hover:text-slate-300 transition-colors ${
            !hasChildren ? 'invisible' : ''
          }`}
        >
          <svg
            className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>

        {/* Key Name */}
        <span className="text-sm text-slate-200 font-mono">{node.key}</span>

        {/* Type Badge */}
        <span className={`text-xs ${getTypeColor(node.type)}`}>
          {node.type}
          {node.type === 'array' && '[]'}
        </span>

        {/* Sample Value (for leaf nodes) */}
        {node.isLeaf && node.value !== null && node.value !== undefined && (
          <span className="text-xs text-slate-500 truncate max-w-[200px]">
            {formatSampleValue(node.value, 30)}
          </span>
        )}

        {/* Drag Handle (for draggable leaf nodes) */}
        {isDraggable && node.isLeaf && (
          <span className="ml-auto text-slate-600 hover:text-purple-400 transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
            </svg>
          </span>
        )}
      </div>

      {/* Children */}
      {hasChildren && isExpanded && (
        <div className="border-l border-slate-700/50 ml-4">
          {node.children!.map((child, index) => (
            <SchemaTreeNode
              key={child.path || index}
              node={child}
              depth={depth + 1}
              onSelect={onSelect}
              selectedPath={selectedPath}
              isDraggable={isDraggable}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default SchemaTreeNode;
