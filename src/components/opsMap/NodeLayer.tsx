import { memo } from 'react';
import type { RoadNode, Scenario } from '../../../shared/types';
import type { ChartGeometry } from '../../lib/chartGeometry';
import type { HoverHandler } from './types';

const NODE_SHAPES: Record<RoadNode['kind'], string> = {
  depot: 'M-7,-7 H7 V7 H-7 Z',
  clinic: 'M-3,-9 H3 V-3 H9 V3 H3 V9 H-3 V3 H-9 V-3 H-3 Z',
  village: 'M0,-8 L8,7 H-8 Z',
  junction: 'M-4,-4 H4 V4 H-4 Z',
  perimeter: 'M0,-9 L9,0 L0,9 L-9,0 Z',
};

interface NodeLayerProps {
  scenario: Scenario;
  geometry: ChartGeometry;
  rendezvousNodeId: string | null;
  onHover: HoverHandler;
  onLeave: () => void;
}

/** Depots, clinics, villages, junctions and perimeters, with the handoff node ringed. */
export const NodeLayer = memo(function NodeLayer({
  scenario,
  geometry: { project },
  rendezvousNodeId,
  onHover,
  onLeave,
}: NodeLayerProps) {
  return scenario.nodes.map((node) => {
    const { x, y } = project(node.position);
    const isRendezvous = rendezvousNodeId === node.id;
    const isDepot = node.id === scenario.depotId;
    const emphasised = node.kind === 'clinic' || isDepot;
    return (
      <g
        key={node.id}
        transform={`translate(${x},${y})`}
        onMouseEnter={() => onHover({ kind: 'node', id: node.id }, { x, y })}
        onMouseLeave={onLeave}
      >
        <circle r={14} fill="transparent" />
        {isRendezvous && (
          <>
            <circle
              className="handoff-pulse"
              r={12}
              fill="none"
              stroke="var(--magenta)"
              strokeWidth={2}
            />
            <circle r={15} fill="none" stroke="var(--magenta)" strokeWidth={2.5} />
          </>
        )}
        <path
          d={NODE_SHAPES[node.kind]}
          fill={node.kind === 'clinic' ? 'var(--hazard)' : isDepot ? 'var(--amber)' : 'var(--ink)'}
          stroke="var(--land)"
          strokeWidth={2}
        />
        <text
          x={13}
          y={4}
          fontSize={12.5}
          fontWeight={emphasised ? 700 : 520}
          fill="var(--ink)"
          paintOrder="stroke"
          stroke="var(--land)"
          strokeWidth={4}
          strokeLinejoin="round"
        >
          {node.name}
        </text>
      </g>
    );
  });
});
