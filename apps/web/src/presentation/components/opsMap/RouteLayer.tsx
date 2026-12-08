import { memo } from 'react';
import type { ChartGeometry } from '../../../application/chartGeometry';
import { toPoints } from '../../../application/chartMath';

interface RouteLayerProps {
  geometry: ChartGeometry;
  missionId: string | null;
  truckPath: readonly string[];
  droneIds: readonly string[];
  /** Previous plan's routes, drawn as a ghost; null when there is nothing to compare. */
  ghost: { truck: readonly string[]; drone: readonly string[] } | null;
  dimmed: boolean;
}

/** Ghost of the previous plan, the truck route (drawn in once per mission) and the drone corridor. */
export const RouteLayer = memo(function RouteLayer({
  geometry: { pt },
  missionId,
  truckPath,
  droneIds,
  ghost,
  dimmed,
}: RouteLayerProps) {
  return (
    <>
      {ghost && (
        <g className="ghost-route" opacity={0.8}>
          {ghost.truck.length > 1 && (
            <polyline
              points={toPoints(ghost.truck.map(pt))}
              fill="none"
              stroke="var(--ink)"
              strokeWidth={3}
              strokeDasharray="1 7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {ghost.drone.length > 1 && (
            <polyline
              points={toPoints(ghost.drone.map(pt))}
              fill="none"
              stroke="var(--magenta)"
              strokeWidth={2}
              strokeDasharray="1 6"
              strokeLinecap="round"
            />
          )}
        </g>
      )}
      {truckPath.length > 1 && (
        <polyline
          key={`route-${missionId}`}
          className="route-draw"
          opacity={dimmed ? 0.35 : 1}
          pathLength={1}
          points={toPoints(truckPath.map(pt))}
          fill="none"
          stroke="var(--amber)"
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {droneIds.length > 1 && (
        <polyline
          className="drone-corridor"
          points={toPoints(droneIds.map(pt))}
          fill="none"
          stroke="var(--magenta)"
          strokeWidth={2.5}
          strokeDasharray="9 5"
          markerMid="url(#drone-arrow)"
          opacity={dimmed ? 0.45 : 1}
        />
      )}
    </>
  );
});
