import { haversineKm, round } from '../core/geo.js';
import type { RoadEdge, RoadNode } from '../types.js';

/** Ratio of road length to great-circle distance (roads wind around terrain). */
const ROAD_TORTUOSITY = 1.3;

/** Fictional Brahmaputra-floodplain operating region used by every scenario. */
export const REGION_NODES: readonly RoadNode[] = [
  {
    id: 'depot-north',
    name: 'North Relief Depot',
    kind: 'depot',
    position: { lat: 26.22, lon: 91.6 },
    dry: true,
  },
  {
    id: 'jn-ridge',
    name: 'Ridge Junction',
    kind: 'junction',
    position: { lat: 26.18, lon: 91.66 },
    dry: true,
  },
  {
    id: 'jn-west',
    name: 'West Junction',
    kind: 'junction',
    position: { lat: 26.14, lon: 91.59 },
    dry: true,
  },
  {
    id: 'jn-river',
    name: 'River Crossing',
    kind: 'junction',
    position: { lat: 26.12, lon: 91.7 },
    dry: false,
  },
  {
    id: 'pr-east',
    name: 'East Embankment',
    kind: 'perimeter',
    position: { lat: 26.16, lon: 91.75 },
    dry: true,
  },
  {
    id: 'pr-south',
    name: 'South Levee',
    kind: 'perimeter',
    position: { lat: 26.08, lon: 91.62 },
    dry: true,
  },
  {
    id: 'vil-ramp',
    name: 'Rampur Village',
    kind: 'village',
    position: { lat: 26.11, lon: 91.78 },
    dry: false,
  },
  {
    id: 'vil-kosi',
    name: 'Kosi Village',
    kind: 'village',
    position: { lat: 26.04, lon: 91.67 },
    dry: false,
  },
  {
    id: 'cl-majuli',
    name: 'Majuli Health Post',
    kind: 'clinic',
    position: { lat: 26.06, lon: 91.74 },
    dry: false,
  },
  {
    id: 'cl-baro',
    name: 'Baro Clinic',
    kind: 'clinic',
    position: { lat: 26.12, lon: 91.84 },
    dry: false,
  },
];

const nodeById = new Map(REGION_NODES.map((n) => [n.id, n]));

type EdgeSpec = readonly [
  id: string,
  from: string,
  to: string,
  depthM: number,
  impassable: boolean,
];

/** Builds road edges whose length derives from node geometry, so km ≥ great-circle distance. */
export function buildEdges(specs: readonly EdgeSpec[]): RoadEdge[] {
  return specs.map(([id, from, to, floodDepthM, impassable]) => {
    const a = nodeById.get(from);
    const b = nodeById.get(to);
    if (!a || !b) throw new Error(`Unknown node in edge ${id}`);
    return {
      id,
      from,
      to,
      km: round(haversineKm(a.position, b.position) * ROAD_TORTUOSITY, 2),
      floodDepthM,
      impassable,
    };
  });
}

/** Peak-monsoon road state: river crossing and eastern approaches are under water. */
export const MONSOON_EDGES: readonly EdgeSpec[] = [
  ['r1', 'depot-north', 'jn-ridge', 0, false],
  ['r2', 'depot-north', 'jn-west', 0, false],
  ['r3', 'jn-ridge', 'pr-east', 0.1, false],
  ['r4', 'jn-west', 'pr-south', 0.2, false],
  ['r5', 'jn-ridge', 'jn-river', 0.9, false],
  ['r6', 'jn-west', 'jn-river', 0.7, false],
  ['r7', 'jn-river', 'cl-majuli', 1.2, true],
  ['r8', 'pr-east', 'vil-ramp', 0.8, false],
  ['r9', 'vil-ramp', 'cl-baro', 1.0, true],
  ['r10', 'pr-south', 'vil-kosi', 0.6, false],
  ['r11', 'vil-kosi', 'cl-majuli', 0.9, false],
  ['r12', 'jn-river', 'vil-ramp', 1.1, true],
];

/** Receding-water road state: the west → river crossing → Majuli corridor is fordable. */
export const RECEDING_EDGES: readonly EdgeSpec[] = MONSOON_EDGES.map((spec) => {
  if (spec[0] === 'r6') return ['r6', 'jn-west', 'jn-river', 0.35, false] as const;
  if (spec[0] === 'r7') return ['r7', 'jn-river', 'cl-majuli', 0.45, false] as const;
  return spec;
});

export const FLOOD_ZONES = [
  {
    id: 'fz-central',
    depthM: 1.1,
    polygon: [
      { lat: 26.145, lon: 91.665 },
      { lat: 26.13, lon: 91.735 },
      { lat: 26.07, lon: 91.775 },
      { lat: 26.025, lon: 91.72 },
      { lat: 26.035, lon: 91.645 },
      { lat: 26.1, lon: 91.66 },
    ],
  },
  {
    id: 'fz-east',
    depthM: 0.9,
    polygon: [
      { lat: 26.14, lon: 91.765 },
      { lat: 26.145, lon: 91.86 },
      { lat: 26.095, lon: 91.865 },
      { lat: 26.09, lon: 91.77 },
    ],
  },
];
