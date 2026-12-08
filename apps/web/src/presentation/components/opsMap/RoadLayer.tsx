import { memo } from 'react';
import { isEdgePassable } from '@lumenair/core/core/routing';
import type { Scenario } from '@lumenair/core/types';
import type { ChartGeometry } from '../../../application/chartGeometry';
import { edgeKey } from '../../../application/chartMath';

interface RoadLayerProps {
  scenario: Scenario;
  geometry: ChartGeometry;
  blocked: ReadonlySet<string>;
  truckEdges: ReadonlySet<string>;
}

function roadStroke(closed: boolean, floodDepthM: number): string {
  if (closed) return 'var(--hazard)';
  if (floodDepthM > 0) return 'var(--water-ink)';
  return 'var(--road)';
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
    const stroke = roadStroke(closed, edge.floodDepthM);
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
