import { memo } from 'react';

/** Flood hatch pattern and drone arrowhead shared by the map overlay layers. */
export const ChartDefs = memo(function ChartDefs() {
  return (
    <defs>
      <pattern id="flood-hatch" width="6" height="6" patternUnits="userSpaceOnUse">
        <path d="M0,3 H6" stroke="var(--water-ink)" strokeWidth="0.8" strokeOpacity="0.55" />
      </pattern>
      <marker
        id="drone-arrow"
        viewBox="0 0 10 10"
        refX="5"
        refY="5"
        markerWidth="7"
        markerHeight="7"
        orient="auto-start-reverse"
      >
        <path d="M0,1 L9,5 L0,9 Z" fill="var(--magenta)" />
      </marker>
    </defs>
  );
});

const COMPASS_TICKS = Array.from({ length: 36 }, (_, i) => i);

interface CompassRoseProps {
  windFromDeg: number;
  windKmh: number;
  overCeiling: boolean;
}

/** Floating compass rose HUD: arrow points where the wind blows toward; red above drone ceiling. */
export const CompassRose = memo(function CompassRose({
  windFromDeg,
  windKmh,
  overCeiling,
}: CompassRoseProps) {
  const tone = overCeiling ? 'var(--hazard)' : 'var(--water-ink)';
  return (
    <svg
      className="compass-hud"
      viewBox="-48 -46 96 116"
      width="92"
      height="110"
      aria-hidden="true"
    >
      <circle r={40} fill="var(--sheet)" fillOpacity={0.92} stroke="var(--ink)" strokeWidth={1} />
      <circle r={34} fill="none" stroke="var(--rule-strong)" strokeWidth={0.6} />
      {COMPASS_TICKS.map((i) => (
        <line
          key={i}
          y1={-40}
          y2={i % 9 === 0 ? -33 : -37}
          stroke="var(--ink)"
          strokeWidth={i % 9 === 0 ? 1.4 : 0.6}
          transform={`rotate(${i * 10})`}
        />
      ))}
      <text y={-22} fontSize={10} fontWeight={700} textAnchor="middle" fill="var(--ink)">
        N
      </text>
      <g transform={`rotate(${(windFromDeg + 180) % 360})`}>
        <path d="M0,22 L0,-14" stroke={tone} strokeWidth={3} strokeLinecap="round" />
        <path d="M-6,-8 L0,-20 L6,-8 Z" fill={tone} />
      </g>
      <rect
        x={-44}
        y={46}
        width={88}
        height={18}
        rx={3}
        fill="var(--sheet)"
        fillOpacity={0.92}
        stroke="var(--rule)"
        strokeWidth={0.75}
      />
      <text
        y={59}
        textAnchor="middle"
        fontSize={11.5}
        fontWeight={650}
        fill={overCeiling ? 'var(--hazard)' : 'var(--ink)'}
      >
        {`Wind ${windKmh} km/h`}
      </text>
    </svg>
  );
});
