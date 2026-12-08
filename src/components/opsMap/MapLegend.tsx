import { memo } from 'react';

interface LineSwatchProps {
  stroke: string;
  width: number;
  dash?: string;
  round?: boolean;
}

function LineSwatch({ stroke, width, dash, round = false }: LineSwatchProps) {
  return (
    <svg aria-hidden="true" width="26" height="8">
      <line
        x1="2"
        y1="4"
        x2="24"
        y2="4"
        stroke={stroke}
        strokeWidth={width}
        strokeDasharray={dash}
        strokeLinecap={round ? 'round' : undefined}
      />
    </svg>
  );
}

/** Chart key. The "previous plan" entry appears only while a ghost route is drawn. */
export const MapLegend = memo(function MapLegend({ showGhost }: { showGhost: boolean }) {
  return (
    <figcaption className="legend mt-3">
      <span className="legend-item">
        <LineSwatch stroke="var(--amber)" width={5} round />
        Truck route
      </span>
      <span className="legend-item">
        <LineSwatch stroke="var(--magenta)" width={2.5} dash="6 3" />
        Drone corridor
      </span>
      <span className="legend-item">
        <svg aria-hidden="true" width="14" height="14">
          <circle cx="7" cy="7" r="5.5" fill="none" stroke="var(--magenta)" strokeWidth="2" />
        </svg>
        Truck-to-drone handoff
      </span>
      {showGhost && (
        <span className="legend-item">
          <LineSwatch stroke="var(--ink)" width={3} dash="1 6" round />
          Previous plan
        </span>
      )}
      <span className="legend-item">
        <LineSwatch stroke="var(--hazard)" width={3} dash="5 4" />
        Closed road
      </span>
      <span className="legend-item">
        <LineSwatch stroke="var(--water-ink)" width={3} round />
        Flooded, passable
      </span>
      <span className="legend-item">
        <svg aria-hidden="true" width="18" height="14">
          <rect x="1" y="1" width="16" height="12" fill="var(--water)" stroke="var(--water-ink)" />
        </svg>
        Floodwater, depth in metres
      </span>
      <span className="legend-item">
        <svg aria-hidden="true" width="64" height="14" viewBox="0 0 64 14">
          <rect x="1" y="2" width="9" height="9" fill="var(--amber)" />
          <path d="M24,2 L29,7 L24,12 L19,7 Z" fill="var(--ink)" />
          <path d="M39,2 L44,12 H34 Z" fill="var(--ink)" />
          <path d="M55,1 H59 V5 H63 V9 H59 V13 H55 V9 H51 V5 H55 Z" fill="var(--hazard)" />
        </svg>
        Depot, dry perimeter, village, clinic
      </span>
    </figcaption>
  );
});
