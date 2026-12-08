import { memo } from 'react';
import { isEdgePassable } from '../../../shared/core/routing';
import type { Scenario } from '../../../shared/types';
import type { ChartGeometry } from '../../lib/chartGeometry';
import { edgeKey } from '../../lib/chartMath';

interface RoadLayerProps {
  scenario: Scenario;
  geometry: ChartGeometry;
  blocked: ReadonlySet<string>;
  truckEdges: ReadonlySet<string>;
}

/** Roads: casing, then line. Closed roads are dashed in hazard red with a cross. */
export const RoadLayer = memo(function RoadLayer({
  scenario,
  geometry: { pt },
  blocked,
  truckEdges,
}: RoadLayerProps) {
  return scenario.edges.map((edge) => {
    const a = pt(edge.from);
    const b = pt(edge.to);
    const closed = !isEdgePassable(edge, scenario.truck, blocked);
    const stroke = closed
      ? 'var(--hazard)'
      : edge.floodDepthM > 0
        ? 'var(--water-ink)'
        : 'var(--road)';
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return (
      <g key={edge.id}>
        <line
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke="var(--land)"
          strokeWidth={7}
          strokeLinecap="round"
        />
        <line
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke={stroke}
          strokeWidth={truckEdges.has(edgeKey(edge.from, edge.to)) ? 2 : 3}
          strokeDasharray={closed ? '7 5' : undefined}
          strokeLinecap="round"
        />
        {closed && (
          <path
            d={`M${mid.x - 5},${mid.y - 5} L${mid.x + 5},${mid.y + 5} M${mid.x + 5},${mid.y - 5} L${mid.x - 5},${mid.y + 5}`}
            stroke="var(--hazard)"
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        )}
      </g>
    );
  });
});
