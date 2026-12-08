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

interface Neighbor {
  to: string;
  edge: RoadEdge;
}

interface Step {
  prev: string;
  edge: RoadEdge;
}

/** Node lookup per graph, built once and reused across every routing call on that graph. */
const nodeIndexCache = new WeakMap<RoadGraph, ReadonlyMap<string, RoadNode>>();

function nodeIndex(graph: RoadGraph): ReadonlyMap<string, RoadNode> {
  let index = nodeIndexCache.get(graph);
  if (!index) {
    index = new Map(graph.nodes.map((n) => [n.id, n]));
    nodeIndexCache.set(graph, index);
  }
  return index;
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

/** Undirected adjacency over passable edges only. O(E). */
function buildAdjacency(
  graph: RoadGraph,
  truck: Truck,
  blocked: ReadonlySet<string>,
): Map<string, Neighbor[]> {
  const adjacency = new Map<string, Neighbor[]>();
  const link = (from: string, neighbor: Neighbor) => {
    const list = adjacency.get(from);
    if (list) list.push(neighbor);
    else adjacency.set(from, [neighbor]);
  };
  for (const edge of graph.edges) {
    if (!isEdgePassable(edge, truck, blocked)) continue;
    link(edge.from, { to: edge.to, edge });
    link(edge.to, { to: edge.from, edge });
  }
  return adjacency;
}

/**
 * Flood-weighted A* road router. Edges that are impassable, operator-blocked or deeper than the
 * truck's wading limit are removed; remaining edges cost km × (1 + penalty × flood ratio).
 * The haversine heuristic is admissible because every road is at least as long as the great circle,
 * and it is memoised per node so each heuristic is computed at most once per search.
 * Runs in O((V + E) log V). Returns `null` when no safe path exists.
 */
export function findRoute(
  graph: RoadGraph,
  fromId: string,
  toId: string,
  truck: Truck,
  blocked: ReadonlySet<string> = new Set(),
): RouteResult | null {
  const byId = nodeIndex(graph);
  const goal = byId.get(toId);
  if (!goal || !byId.has(fromId)) return null;
  if (fromId === toId) return { path: [fromId], km: 0, etaMin: 0, floodRisk: 0 };

  const adjacency = buildAdjacency(graph, truck, blocked);
  const heuristics = new Map<string, number>();
  const heuristic = (id: string, node: RoadNode): number => {
    let h = heuristics.get(id);
    if (h === undefined) {
      h = haversineKm(node.position, goal.position);
      heuristics.set(id, h);
    }
    return h;
  };

  const gScore = new Map<string, number>([[fromId, 0]]);
  const cameFrom = new Map<string, Step>();
  const open = new MinHeap<string>();
  const closed = new Set<string>();
  open.push(fromId, 0);

  for (let current = open.pop(); current !== undefined; current = open.pop()) {
    if (current === toId) return reconstruct(cameFrom, toId, truck);
    if (closed.has(current)) continue;
    closed.add(current);
    const currentScore = gScore.get(current) ?? Infinity;
    for (const { to, edge } of adjacency.get(current) ?? []) {
      if (closed.has(to)) continue;
      const tentative = currentScore + edge.km * (1 + FLOOD_COST_PENALTY * floodRatio(edge, truck));
      const node = byId.get(to);
      if (!node || tentative >= (gScore.get(to) ?? Infinity)) continue;
      gScore.set(to, tentative);
      cameFrom.set(to, { prev: current, edge });
      open.push(to, tentative + heuristic(to, node));
    }
  }
  return null;
}

/** Walks the predecessor chain back to the start; O(path length). */
function reconstruct(cameFrom: ReadonlyMap<string, Step>, toId: string, truck: Truck): RouteResult {
  const reversed = [toId];
  let km = 0;
  let hours = 0;
  let floodRisk = 0;
  for (let step = cameFrom.get(toId); step; step = cameFrom.get(step.prev)) {
    const ratio = floodRatio(step.edge, truck);
    km += step.edge.km;
    hours += step.edge.km / (truck.speedKmh * (1 - FLOOD_SLOWDOWN * ratio));
    floodRisk = Math.max(floodRisk, ratio);
    reversed.push(step.prev);
  }
  return {
    path: reversed.reverse(),
    km: round(km),
    etaMin: round(hours * 60),
    floodRisk: round(floodRisk, 2),
  };
}
