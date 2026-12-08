import type { Scenario } from '@lumenair/core/types';
import { VIEW, type ChartGeometry } from './chartGeometry';
import type { Pt } from './playback';

/** Inner neatline inset: graticule labels live in the margin outside it. */
const FRAME = 22;
const GRID_STEP_DEG = 0.05;
const KM_PER_DEG_LAT = 111.32;
/** Degrees of padding so the graticule extends past the outermost feature. */
const ENVELOPE_PAD_LAT = 0.2;
const ENVELOPE_PAD_LON = 0.3;
/** A graticule line must sit this many pixels inside the neatline before it is labelled. */
const GRATICULE_INSET_PX = 4;
/** Horizontal offsets (px) standing in for each node's name label. */
const LABEL_OFFSETS_PX = [40, 80] as const;
/** Sample points along each road that a depth sounding should avoid. */
const ROAD_SAMPLE_FRACTIONS = [0.25, 0.5, 0.75] as const;
/** Length of the chart's scale bar. */
export const SCALE_KM = 5;

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface ChartFrame {
  inner: Rect;
  latLines: { lat: number; y: number }[];
  lonLines: { lon: number; x: number }[];
  /** Pixels covered by SCALE_KM, measured along a meridian. */
  scalePx: number;
}

export const toPoints = (pts: readonly Pt[]): string => pts.map((p) => `${p.x},${p.y}`).join(' ');

/** Direction-independent key for the road between two nodes. */
export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Degrees → chart graticule label, e.g. 26°05′N. */
export function dm(value: number, pos: string, neg: string): string {
  const abs = Math.abs(value);
  const deg = Math.floor(abs + 1e-9);
  const min = Math.round((abs - deg) * 60);
  return `${deg}°${String(min).padStart(2, '0')}′${value >= 0 ? pos : neg}`;
}

function gridValues(min: number, max: number): number[] {
  const out: number[] = [];
  for (let v = Math.ceil(min / GRID_STEP_DEG) * GRID_STEP_DEG; v <= max; v += GRID_STEP_DEG) {
    out.push(Math.round(v * 1000) / 1000);
  }
  return out;
}

/** Ray-casting point-in-polygon test. */
export function insidePolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (!a || !b) continue;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

const SOUNDING_OFFSETS: readonly Pt[] = [-40, -20, 0, 20, 40].flatMap((dx) =>
  [-30, -15, 0, 15, 30].map((dy) => ({ x: dx, y: dy })),
);

/** Places a depth sounding inside the flood polygon, as far as possible from busy features. */
export function soundingSpot(poly: readonly Pt[], avoid: readonly Pt[]): Pt {
  let sx = 0;
  let sy = 0;
  for (const p of poly) {
    sx += p.x;
    sy += p.y;
  }
  const c = { x: sx / poly.length, y: sy / poly.length };
  let best = c;
  let bestScore = -1;
  for (const o of SOUNDING_OFFSETS) {
    const cand = { x: c.x + o.x, y: c.y + o.y };
    if (!insidePolygon(cand, poly)) continue;
    let score = Infinity;
    for (const a of avoid) score = Math.min(score, Math.hypot(a.x - cand.x, (a.y - cand.y) * 2));
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

/** Graticule, neatline and scale bar: depends only on the scenario's geometry. */
export function chartFrame({ allPoints, project }: ChartGeometry): ChartFrame {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of allPoints) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }
  const env = {
    minLat: minLat - ENVELOPE_PAD_LAT,
    maxLat: maxLat + ENVELOPE_PAD_LAT,
    minLon: minLon - ENVELOPE_PAD_LON,
    maxLon: maxLon + ENVELOPE_PAD_LON,
  };
  const inner = { x0: FRAME, y0: FRAME, x1: VIEW.width - FRAME, y1: VIEW.height - FRAME };
  const latLines = gridValues(env.minLat, env.maxLat)
    .map((lat) => ({ lat, y: project({ lat, lon: env.minLon }).y }))
    .filter((l) => l.y > inner.y0 + GRATICULE_INSET_PX && l.y < inner.y1 - GRATICULE_INSET_PX);
  const lonLines = gridValues(env.minLon, env.maxLon)
    .map((lon) => ({ lon, x: project({ lat: env.minLat, lon }).x }))
    .filter((l) => l.x > inner.x0 + GRATICULE_INSET_PX && l.x < inner.x1 - GRATICULE_INSET_PX);
  const midLat = (minLat + maxLat) / 2;
  const lon = allPoints[0]?.lon ?? 0;
  const scalePx = Math.abs(
    project({ lat: midLat, lon }).y - project({ lat: midLat + SCALE_KM / KM_PER_DEG_LAT, lon }).y,
  );
  return { inner, latLines, lonLines, scalePx };
}

/** Features a depth sounding should keep clear of: nodes, their labels and road midpoints. */
export function soundingObstacles(scenario: Scenario, { project, pt }: ChartGeometry): Pt[] {
  const out: Pt[] = [];
  for (const n of scenario.nodes) {
    const p = project(n.position);
    out.push(p, ...LABEL_OFFSETS_PX.map((dx) => ({ x: p.x + dx, y: p.y })));
  }
  for (const e of scenario.edges) {
    const a = pt(e.from);
    const b = pt(e.to);
    for (const t of ROAD_SAMPLE_FRACTIONS) {
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

/** Keys of every road the truck drives on. */
export function truckEdgeKeys(path: readonly string[]): Set<string> {
  const keys = new Set<string>();
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    if (a && b) keys.add(edgeKey(a, b));
  }
  return keys;
}
