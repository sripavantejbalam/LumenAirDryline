import { memo } from 'react';
import type { Scenario } from '@lumenair/core/types';
import type { ChartGeometry } from '../../../application/chartGeometry';
import type { HoverHandler } from './types';

interface RoadHitLayerProps {
  scenario: Scenario;
  geometry: ChartGeometry;
  hoveredEdgeId: string | null;
  onHover: HoverHandler;
  onToggleEdge?: (edgeId: string) => void;
}

/** Wide transparent hit areas drawn above the routes so every road can be hovered and toggled. */
export const RoadHitLayer = memo(function RoadHitLayer({
  scenario,
  geometry: { pt },
  hoveredEdgeId,
  onHover,
  onToggleEdge,
}: RoadHitLayerProps) {
  return scenario.edges.map((edge) => {
    const a = pt(edge.from);
    const b = pt(edge.to);
    const hovered = hoveredEdgeId === edge.id;
    return (
      <line
        key={`hit-${edge.id}`}
        data-edge={edge.id}
        className="road-hit"
        x1={a.x}
        y1={a.y}
        x2={b.x}
        y2={b.y}
        stroke={hovered ? 'var(--ink)' : 'transparent'}
        strokeOpacity={hovered ? 0.18 : 1}
        strokeWidth={16}
        strokeLinecap="round"
        onMouseEnter={() =>
          onHover({ kind: 'edge', id: edge.id }, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
        }
        onClick={() => onToggleEdge?.(edge.id)}
      />
    );
  });
});
