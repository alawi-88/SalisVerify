'use client';

interface ConnectionLineProps {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  isActive?: boolean;
  isHovered?: boolean;
  onDelete?: () => void;
  color?: string;
}

/**
 * ConnectionLine - SVG bezier curve connecting workflow outputs to form inputs
 *
 * Features:
 * - Smooth bezier curve that adjusts based on distance
 * - Hover state for delete action
 * - Color customization
 * - Animated drawing
 */
export function ConnectionLine({
  startX,
  startY,
  endX,
  endY,
  isActive = false,
  isHovered = false,
  onDelete,
  color = '#a855f7', // Purple
}: ConnectionLineProps) {
  // Calculate control points for a smooth curve
  const distance = Math.abs(endX - startX);
  const controlPointOffset = Math.max(50, distance * 0.4);

  const pathD = `M ${startX} ${startY} C ${startX + controlPointOffset} ${startY}, ${endX - controlPointOffset} ${endY}, ${endX} ${endY}`;

  // Calculate midpoint for delete button
  const midX = (startX + endX) / 2;
  const midY = (startY + endY) / 2;

  return (
    <g className="connection-line">
      {/* Shadow/glow effect */}
      <path
        d={pathD}
        stroke={color}
        strokeWidth={isActive ? 4 : 3}
        fill="none"
        opacity={0.2}
        strokeLinecap="round"
      />

      {/* Main line */}
      <path
        d={pathD}
        stroke={isHovered ? '#f472b6' : color}
        strokeWidth={isActive ? 3 : 2}
        fill="none"
        strokeLinecap="round"
        className="transition-colors duration-200"
        style={{
          filter: isActive ? 'drop-shadow(0 0 4px rgba(168, 85, 247, 0.5))' : undefined,
        }}
      />

      {/* Animated dots (optional - for visual interest) */}
      {isActive && (
        <circle r={3} fill={color}>
          <animateMotion dur="2s" repeatCount="indefinite">
            <mpath href={`#path-${startX}-${startY}`} />
          </animateMotion>
        </circle>
      )}

      {/* Invisible wider path for easier clicking */}
      {onDelete && (
        <path
          d={pathD}
          stroke="transparent"
          strokeWidth={12}
          fill="none"
          className="cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        />
      )}

      {/* Delete button at midpoint */}
      {onDelete && isHovered && (
        <g
          transform={`translate(${midX}, ${midY})`}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="cursor-pointer"
        >
          <circle r={10} fill="#1e293b" stroke="#ef4444" strokeWidth={2} />
          <path
            d="M -4 -4 L 4 4 M -4 4 L 4 -4"
            stroke="#ef4444"
            strokeWidth={2}
            strokeLinecap="round"
          />
        </g>
      )}
    </g>
  );
}

export default ConnectionLine;
