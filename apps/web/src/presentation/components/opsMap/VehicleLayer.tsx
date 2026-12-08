import { toPoints } from '../../../application/chartMath';
import { positionAt, trailAt, type Timeline } from '../../../application/playback';

interface VehicleLayerProps {
  timeline: Timeline;
  t: number;
}

/** Playback trails and moving vehicle markers; the only layer that changes every frame. */
export function VehicleLayer({ timeline, t }: VehicleLayerProps) {
  const truckPos = positionAt(timeline.truck, t);
  const truckTrail = trailAt(timeline.truck, t);
  const drone = t >= timeline.truck.end ? timeline.drone : null;
  const dronePos = drone ? positionAt(drone, t) : null;
  const droneTrail = drone ? trailAt(drone, t) : [];

  return (
    <>
      {truckTrail.length > 1 && (
        <polyline
          points={toPoints(truckTrail)}
          fill="none"
          stroke="var(--amber)"
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {droneTrail.length > 1 && (
        <polyline
          points={toPoints(droneTrail)}
          fill="none"
          stroke="var(--magenta)"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      <g className="vehicle" transform={`translate(${truckPos.x},${truckPos.y})`}>
        <rect
          x={-11}
          y={-8}
          width={22}
          height={16}
          rx={3}
          fill="var(--amber)"
          stroke="var(--land)"
          strokeWidth={2}
        />
        <path d="M-6,-3 h7 v6 h-7 z M2,-1 h3 l2,2 v2 h-5 z" fill="var(--land)" />
      </g>
      {dronePos && (
        <g className="vehicle" transform={`translate(${dronePos.x},${dronePos.y})`}>
          <circle r={13} fill="var(--land)" opacity={0.85} />
          <path
            d="M-7,-7 L7,7 M7,-7 L-7,7"
            stroke="var(--magenta)"
            strokeWidth={2.5}
            strokeLinecap="round"
          />
          {[-7, 7].flatMap((dx) =>
            [-7, 7].map((dy) => (
              <circle
                key={`${dx}${dy}`}
                cx={dx}
                cy={dy}
                r={3.2}
                fill="none"
                stroke="var(--magenta)"
                strokeWidth={1.6}
              />
            )),
          )}
        </g>
      )}
    </>
  );
}
