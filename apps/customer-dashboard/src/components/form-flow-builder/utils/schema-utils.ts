/**
 * Schema utilities for building and working with workflow response schemas
 */

export interface SchemaNode {
  path: string;        // Full dot-notation path (e.g., "contactInfo.mobileNo")
  key: string;         // Current key name (e.g., "mobileNo")
  type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'null';
  value: unknown;      // Sample value for display
  children?: SchemaNode[];
  isLeaf: boolean;
  isExpanded?: boolean;
}

/**
 * Get the type of a value for display
 */
function getValueType(value: unknown): SchemaNode['type'] {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  return 'string';
}

/**
 * Build a schema tree from workflow response data
 * This creates a hierarchical representation of the response structure
 * that can be displayed in a tree view for field selection
 */
export function buildSchemaTree(
  data: Record<string, unknown>,
  parentPath: string = ''
): SchemaNode[] {
  if (!data || typeof data !== 'object') {
    return [];
  }

  return Object.entries(data).map(([key, value]) => {
    const path = parentPath ? `${parentPath}.${key}` : key;
    const type = getValueType(value);

    // Handle nested objects
    if (type === 'object' && value !== null) {
      return {
        path,
        key,
        type: 'object',
        value: null,
        children: buildSchemaTree(value as Record<string, unknown>, path),
        isLeaf: false,
        isExpanded: false,
      };
    }

    // Handle arrays - show structure of first element if it exists
    if (type === 'array' && Array.isArray(value)) {
      if (value.length > 0) {
        const firstItem = value[0];
        if (typeof firstItem === 'object' && firstItem !== null) {
          return {
            path,
            key: `${key}`,
            type: 'array',
            value: `[${value.length} items]`,
            children: buildSchemaTree(firstItem as Record<string, unknown>, `${path}[0]`),
            isLeaf: false,
            isExpanded: false,
          };
        }
        // Array of primitives
        return {
          path,
          key,
          type: 'array',
          value: `[${value.length} items]: ${JSON.stringify(value.slice(0, 3))}${value.length > 3 ? '...' : ''}`,
          isLeaf: true,
        };
      }
      // Empty array
      return {
        path,
        key,
        type: 'array',
        value: '[]',
        isLeaf: true,
      };
    }

    // Leaf node (primitive value)
    return {
      path,
      key,
      type,
      value,
      isLeaf: true,
    };
  });
}

/**
 * Generate the field path for form flow executor
 * The executor expects paths prefixed with "step.data."
 */
export function generateFieldPath(responsePath: string): string {
  // If the path already starts with step.data, return as-is
  if (responsePath.startsWith('step.data.')) {
    return responsePath;
  }
  return `step.data.${responsePath}`;
}

/**
 * Extract the response path from a full field path
 * Removes the "step.data." prefix if present
 */
export function extractResponsePath(fieldPath: string): string {
  if (fieldPath.startsWith('step.data.')) {
    return fieldPath.slice('step.data.'.length);
  }
  return fieldPath;
}

/**
 * Format a sample value for display
 * Truncates long strings and formats objects/arrays nicely
 */
export function formatSampleValue(value: unknown, maxLength: number = 50): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';

  if (typeof value === 'string') {
    if (value.length > maxLength) {
      return `"${value.slice(0, maxLength)}..."`;
    }
    return `"${value}"`;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  if (Array.isArray(value)) {
    return `[${value.length} items]`;
  }

  if (typeof value === 'object') {
    const keys = Object.keys(value);
    return `{${keys.slice(0, 3).join(', ')}${keys.length > 3 ? ', ...' : ''}}`;
  }

  return String(value);
}

/**
 * Get type badge color for UI display
 */
export function getTypeColor(type: SchemaNode['type']): string {
  switch (type) {
    case 'string':
      return 'text-green-400';
    case 'number':
      return 'text-blue-400';
    case 'boolean':
      return 'text-purple-400';
    case 'array':
      return 'text-yellow-400';
    case 'object':
      return 'text-orange-400';
    case 'null':
      return 'text-slate-500';
    default:
      return 'text-slate-400';
  }
}

/**
 * Find all leaf nodes (selectable fields) in a schema tree
 */
export function findLeafNodes(nodes: SchemaNode[]): SchemaNode[] {
  const leaves: SchemaNode[] = [];

  function traverse(nodeList: SchemaNode[]) {
    for (const node of nodeList) {
      if (node.isLeaf) {
        leaves.push(node);
      }
      if (node.children) {
        traverse(node.children);
      }
    }
  }

  traverse(nodes);
  return leaves;
}

/**
 * Search for nodes matching a query string
 * Searches both key names and paths
 */
export function searchSchemaTree(
  nodes: SchemaNode[],
  query: string
): SchemaNode[] {
  const lowerQuery = query.toLowerCase();
  const matches: SchemaNode[] = [];

  function traverse(nodeList: SchemaNode[]) {
    for (const node of nodeList) {
      if (
        node.key.toLowerCase().includes(lowerQuery) ||
        node.path.toLowerCase().includes(lowerQuery)
      ) {
        matches.push(node);
      }
      if (node.children) {
        traverse(node.children);
      }
    }
  }

  traverse(nodes);
  return matches;
}
