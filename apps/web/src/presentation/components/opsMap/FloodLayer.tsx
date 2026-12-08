import { memo, useMemo } from 'react';
import type { Scenario } from '@lumenair/core/types';
import type { ChartGeometry } from '../../../application/chartGeometry';
import { soundingObstacles, soundingSpot, toPoints } from '../../../application/chartMath';
import type { HoverHandler } from './types';

interface FloodLayerProps {
  scenario: Scenario;
  geometry: ChartGeometry;
  onHover: HoverHandler;
  onLeave: () => void;
}

/** Floodwater: tint, hatching, shoreline and a depth sounding. Static per scenario. */
export const FloodLayer = memo(function FloodLayer({
  scenario,
  geometry,
  onHover,
  onLeave,
}: FloodLayerProps) {
  const zones = useMemo(() => {
    const avoid = soundingObstacles(scenario, geometry);
    return scenario.floodZones.map((zone) => {
      const pts = zone.polygon.map(geometry.project);
      return { zone, points: toPoints(pts), label: soundingSpot(pts, avoid) };
    });
  }, [scenario, geometry]);

  return zones.map(({ zone, points, label }) => (
    <g
      key={zone.id}
      style={{ pointerEvents: 'auto' }}
      onMouseEnter={() => onHover({ kind: 'zone', id: zone.id }, label)}
      onMouseLeave={onLeave}
    >
      <polygon points={points} fill="var(--water)" fillOpacity={0.5} />
      <polygon points={points} fill="url(#flood-hatch)" />
      <polygon
        points={points}
        fill="none"
        stroke="var(--water-ink)"
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <text
        className="sounding"
        x={label.x}
        y={label.y + 4}
        textAnchor="middle"
        fontSize={13}
        fill="var(--water-ink)"
        paintOrder="stroke"
        stroke="var(--water)"
        strokeWidth={4}
      >
        {`${zone.depthM} m`}
      </text>
    </g>
  ));
});
