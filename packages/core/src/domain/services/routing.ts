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

  const frontier: Frontier = {
    truck,
    byId,
    adjacency,
    heuristic,
    gScore: new Map([[fromId, 0]]),
    cameFrom: new Map(),
    open: new MinHeap(),
    closed: new Set(),
  };
  frontier.open.push(fromId, 0);

  for (let current = frontier.open.pop(); current !== undefined; current = frontier.open.pop()) {
    if (current === toId) return reconstruct(frontier.cameFrom, toId, truck);
    if (frontier.closed.has(current)) continue;
    frontier.closed.add(current);
    relax(frontier, current);
  }
  return null;
}

interface Frontier {
  truck: Truck;
  byId: ReadonlyMap<string, RoadNode>;
  adjacency: Map<string, Neighbor[]>;
  heuristic: (id: string, node: RoadNode) => number;
  gScore: Map<string, number>;
  cameFrom: Map<string, Step>;
  open: MinHeap<string>;
  closed: Set<string>;
}

/** Relaxes every passable neighbour of `current`. O(degree). */
function relax(frontier: Frontier, current: string): void {
  const currentScore = frontier.gScore.get(current) ?? Infinity;
  for (const { to, edge } of frontier.adjacency.get(current) ?? []) {
    if (frontier.closed.has(to)) continue;
    const penalty = 1 + FLOOD_COST_PENALTY * floodRatio(edge, frontier.truck);
    const tentative = currentScore + edge.km * penalty;
    const node = frontier.byId.get(to);
    if (!node || tentative >= (frontier.gScore.get(to) ?? Infinity)) continue;
    frontier.gScore.set(to, tentative);
    frontier.cameFrom.set(to, { prev: current, edge });
    frontier.open.push(to, tentative + frontier.heuristic(to, node));
  }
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
