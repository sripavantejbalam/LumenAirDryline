import type { RoadEdge, RoadNode, Truck } from '../types.js';
import { haversineKm, round } from './geo.js';
import { MinHeap } from './minHeap.js';

/** Extra cost multiplier applied per unit of (flood depth / truck wading limit). */
const FLOOD_COST_PENALTY = 2;
/** Fraction of cruise speed lost when wading at the truck's maximum depth. */
const FLOOD_SLOWDOWN = 0.5;

export interface RoadGraph {
  nodes: readonly RoadNode[];
  edges: readonly RoadEdge[];
}

export interface RouteResult {
  path: string[];
  km: number;
  etaMin: number;
  floodRisk: number;
}

/** True when a truck may legally and safely traverse the edge. */
export function isEdgePassable(
  edge: RoadEdge,
  truck: Truck,
  blocked: ReadonlySet<string>,
): boolean {
  return !edge.impassable && !blocked.has(edge.id) && edge.floodDepthM <= truck.maxWadingDepthM;
}

/** Flood exposure of an edge for this truck, in [0, 1]. */
function floodRatio(edge: RoadEdge, truck: Truck): number {
  if (truck.maxWadingDepthM === 0) return edge.floodDepthM > 0 ? 1 : 0;
  return Math.min(1, edge.floodDepthM / truck.maxWadingDepthM);
}

function buildAdjacency(graph: RoadGraph, truck: Truck, blocked: ReadonlySet<string>) {
  const adjacency = new Map<string, { to: string; edge: RoadEdge }[]>();
  for (const edge of graph.edges) {
    if (!isEdgePassable(edge, truck, blocked)) continue;
    adjacency.set(edge.from, [...(adjacency.get(edge.from) ?? []), { to: edge.to, edge }]);
    adjacency.set(edge.to, [...(adjacency.get(edge.to) ?? []), { to: edge.from, edge }]);
  }
  return adjacency;
}

/**
 * Flood-weighted A* road router. Edges that are impassable, operator-blocked or deeper than the
 * truck's wading limit are removed; remaining edges cost km × (1 + penalty × flood ratio).
 * The haversine heuristic is admissible because every road is at least as long as the great circle.
 * Returns `null` when no safe path exists.
 */
export function findRoute(
  graph: RoadGraph,
  fromId: string,
  toId: string,
  truck: Truck,
  blocked: ReadonlySet<string> = new Set(),
): RouteResult | null {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const goal = byId.get(toId);
  if (!goal || !byId.has(fromId)) return null;
  if (fromId === toId) return { path: [fromId], km: 0, etaMin: 0, floodRisk: 0 };

  const adjacency = buildAdjacency(graph, truck, blocked);
  const gScore = new Map<string, number>([[fromId, 0]]);
  const cameFrom = new Map<string, { prev: string; edge: RoadEdge }>();
  const open = new MinHeap<string>();
  const closed = new Set<string>();
  open.push(fromId, 0);

  while (open.size > 0) {
    const current = open.pop() as string;
    if (current === toId) return reconstruct(cameFrom, toId, truck);
    if (closed.has(current)) continue;
    closed.add(current);
    for (const { to, edge } of adjacency.get(current) ?? []) {
      const tentative =
        (gScore.get(current) ?? Infinity) +
        edge.km * (1 + FLOOD_COST_PENALTY * floodRatio(edge, truck));
      if (tentative < (gScore.get(to) ?? Infinity)) {
        gScore.set(to, tentative);
        cameFrom.set(to, { prev: current, edge });
        const node = byId.get(to) as RoadNode;
        open.push(to, tentative + haversineKm(node.position, goal.position));
      }
    }
  }
  return null;
}

function reconstruct(
  cameFrom: Map<string, { prev: string; edge: RoadEdge }>,
  toId: string,
  truck: Truck,
): RouteResult {
  const path = [toId];
  let km = 0;
  let hours = 0;
  let floodRisk = 0;
  let step = cameFrom.get(toId);
  while (step) {
    const ratio = floodRatio(step.edge, truck);
    km += step.edge.km;
    hours += step.edge.km / (truck.speedKmh * (1 - FLOOD_SLOWDOWN * ratio));
    floodRisk = Math.max(floodRisk, ratio);
    path.unshift(step.prev);
    step = cameFrom.get(step.prev);
  }
  return { path, km: round(km), etaMin: round(hours * 60), floodRisk: round(floodRisk, 2) };
}
