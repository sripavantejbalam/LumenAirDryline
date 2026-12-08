import { memo } from 'react';
import { VIEW } from '../../lib/chartGeometry';
import { dm, SCALE_KM, type ChartFrame } from '../../lib/chartMath';

/** Land sheet clip, flood hatch and drone arrowhead shared by every layer. */
export const ChartDefs = memo(function ChartDefs({ frame: { inner } }: { frame: ChartFrame }) {
  return (
    <defs>
      <pattern id="flood-hatch" width="6" height="6" patternUnits="userSpaceOnUse">
        <path d="M0,3 H6" stroke="var(--water-ink)" strokeWidth="0.8" strokeOpacity="0.55" />
      </pattern>
      <clipPath id="neatline">
        <rect x={inner.x0} y={inner.y0} width={inner.x1 - inner.x0} height={inner.y1 - inner.y0} />
      </clipPath>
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

/** Graticule lines inside the neatline. */
export const Graticule = memo(function Graticule({ frame }: { frame: ChartFrame }) {
  const { inner, latLines, lonLines } = frame;
  return (
    <>
      {latLines.map((l) => (
        <line
          key={`lat${l.lat}`}
          x1={inner.x0}
          x2={inner.x1}
          y1={l.y}
          y2={l.y}
          stroke="var(--land-edge)"
          strokeWidth={0.8}
        />
      ))}
      {lonLines.map((l) => (
        <line
          key={`lon${l.lon}`}
          y1={inner.y0}
          y2={inner.y1}
          x1={l.x}
          x2={l.x}
          stroke="var(--land-edge)"
          strokeWidth={0.8}
        />
      ))}
    </>
  );
});

/** 0 – SCALE_KM alternating scale bar in the lower-left corner. */
export const ScaleBar = memo(function ScaleBar({ frame }: { frame: ChartFrame }) {
  const { inner, scalePx } = frame;
  return (
    <g transform={`translate(${inner.x0 + 18},${inner.y1 - 22})`}>
      <rect x={-6} y={-16} width={scalePx + 40} height={28} fill="var(--land)" opacity={0.85} />
      <rect x={0} y={0} width={scalePx / 2} height={5} fill="var(--ink)" />
      <rect
        x={scalePx / 2}
        y={0}
        width={scalePx / 2}
        height={5}
        fill="var(--land)"
        stroke="var(--ink)"
        strokeWidth={1}
      />
      <text x={0} y={-5} fontSize={11} fill="var(--ink)">
        0
      </text>
      <text x={scalePx} y={-5} fontSize={11} fill="var(--ink)" textAnchor="middle">
        {`${SCALE_KM} km`}
      </text>
    </g>
  );
});

/** Double-rule neatline and the lat/lon labels in the margin. */
export const ChartMargin = memo(function ChartMargin({ frame }: { frame: ChartFrame }) {
  const { inner, latLines, lonLines } = frame;
  return (
    <>
      <rect
        x={inner.x0}
        y={inner.y0}
        width={inner.x1 - inner.x0}
        height={inner.y1 - inner.y0}
        fill="none"
        stroke="var(--ink)"
        strokeWidth={1.25}
      />
      <rect
        x={inner.x0 - 4}
        y={inner.y0 - 4}
        width={inner.x1 - inner.x0 + 8}
        height={inner.y1 - inner.y0 + 8}
        fill="none"
        stroke="var(--rule-strong)"
        strokeWidth={0.6}
      />
      {latLines.map((l) => (
        <text
          key={`latl${l.lat}`}
          x={inner.x0 - 7}
          y={l.y}
          fontSize={9.5}
          fill="var(--muted)"
          textAnchor="middle"
          transform={`rotate(-90 ${inner.x0 - 9} ${l.y})`}
        >
          {dm(l.lat, 'N', 'S')}
        </text>
      ))}
      {lonLines.map((l) => (
        <text
          key={`lonl${l.lon}`}
          x={l.x}
          y={VIEW.height - 7}
          fontSize={9.5}
          fill="var(--muted)"
          textAnchor="middle"
        >
          {dm(l.lon, 'E', 'W')}
        </text>
      ))}
    </>
  );
});

const COMPASS_TICKS = Array.from({ length: 36 }, (_, i) => i);

interface CompassRoseProps {
  frame: ChartFrame;
  windFromDeg: number;
  windKmh: number;
  overCeiling: boolean;
}

/** Compass rose: the arrow points where the wind blows toward; red above the drone ceiling. */
export const CompassRose = memo(function CompassRose({
  frame: { inner },
  windFromDeg,
  windKmh,
  overCeiling,
}: CompassRoseProps) {
  const tone = overCeiling ? 'var(--hazard)' : 'var(--water-ink)';
  return (
    <g transform={`translate(${inner.x1 - 58},${inner.y0 + 58})`}>
      <circle r={40} fill="var(--sheet)" stroke="var(--ink)" strokeWidth={1} />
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
      <rect x={-44} y={46} width={88} height={18} rx={2} fill="var(--sheet)" />
      <text
        y={59}
        textAnchor="middle"
        fontSize={12}
        fontWeight={650}
        fill={overCeiling ? 'var(--hazard)' : 'var(--ink)'}
      >
        {`Wind ${windKmh} km/h`}
      </text>
    </g>
  );
});
