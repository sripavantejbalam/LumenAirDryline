import type { Coordinate, Drone, RoadNode, Truck, Wind } from '../types.js';
import { planFlight, type FlightPlan } from './dronePhysics.js';
import { haversineKm, round } from './geo.js';
import { findRoute, type RoadGraph, type RouteResult } from './routing.js';

/** Minutes to unload, arm and launch the drone once the truck reaches the handoff node. */
export const LAUNCH_PREP_MIN = 4;

export interface RendezvousInput {
  graph: RoadGraph;
  depotId: string;
  truck: Truck;
  drone: Drone;
  wind: Wind;
  blocked: ReadonlySet<string>;
  stopIds: readonly string[];
  payloadKg: number;
}

export interface RendezvousPlan {
  deliveryMode: 'hybrid' | 'truck-only' | 'hold';
  rendezvousNodeId: string | null;
  truck: RouteResult | null;
  flight: FlightPlan | null;
  stopOrder: string[];
  totalEtaMin: number | null;
  candidatesEvaluated: number;
}

/** Orders stops greedily by nearest neighbour starting from `origin` (deterministic). */
export function orderStops(origin: Coordinate, stops: readonly RoadNode[]): RoadNode[] {
  const remaining = [...stops];
  const ordered: RoadNode[] = [];
  let cursor = origin;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestKm = Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      const node = remaining[i];
      if (!node) continue;
      const km = haversineKm(cursor, node.position);
      if (km < bestKm) {
        bestKm = km;
        bestIdx = i;
      }
    }
    const [next] = remaining.splice(bestIdx, 1);
    if (!next) break;
    ordered.push(next);
    cursor = next.position;
  }
  return ordered;
}

/** Truck-only multi-stop road route from the depot through every stop, or null if any leg is cut. */
export function truckDirect(
  input: RendezvousInput,
  stops: readonly RoadNode[],
): RouteResult | null {
  let at = input.depotId;
  const total: RouteResult = { path: [at], km: 0, etaMin: 0, floodRisk: 0 };
  for (const stop of stops) {
    const leg = findRoute(input.graph, at, stop.id, input.truck, input.blocked);
    if (!leg) return null;
    total.path.push(...leg.path.slice(1));
    total.km = round(total.km + leg.km);
    total.etaMin = round(total.etaMin + leg.etaMin);
    total.floodRisk = Math.max(total.floodRisk, leg.floodRisk);
    at = stop.id;
  }
  return total;
}

interface HandoffAttempt {
  road: RouteResult;
  order: RoadNode[];
  flight: FlightPlan;
}

/** Truck route to one dry node plus the drone sortie launched from it. Null when the road is cut. */
function attemptHandoff(
  input: RendezvousInput,
  node: RoadNode,
  stops: readonly RoadNode[],
): HandoffAttempt | null {
  const road = findRoute(input.graph, input.depotId, node.id, input.truck, input.blocked);
  if (!road) return null;
  const order = orderStops(node.position, stops);
  const flight = planFlight(
    node.position,
    order.map((stop) => stop.position),
    input.drone,
    input.wind,
    input.payloadKg,
  );
  return { road, order, flight };
}

function hybridOffer(
  nodeId: string,
  attempt: HandoffAttempt,
  evaluated: number,
): { plan: RendezvousPlan; eta: number } {
  const eta = round(attempt.road.etaMin + LAUNCH_PREP_MIN + attempt.flight.deliveryMin);
  return {
    eta,
    plan: {
      deliveryMode: 'hybrid',
      rendezvousNodeId: nodeId,
      truck: attempt.road,
      flight: attempt.flight,
      stopOrder: attempt.order.map((stop) => stop.id),
      totalEtaMin: eta,
      candidatesEvaluated: evaluated,
    },
  };
}

interface HybridSearch {
  best: RendezvousPlan | null;
  bestEta: number;
  firstAbort: FlightPlan | null;
}

/** Earliest safe truck→drone handoff among the dry perimeter nodes. */
function searchHybrids(
  input: RendezvousInput,
  stops: readonly RoadNode[],
  candidates: readonly RoadNode[],
): HybridSearch {
  const found: HybridSearch = { best: null, bestEta: Infinity, firstAbort: null };
  for (const node of candidates) {
    const attempt = attemptHandoff(input, node, stops);
    if (!attempt) continue;
    if (attempt.flight.status === 'abort') {
      found.firstAbort ??= attempt.flight;
      continue;
    }
    const offer = hybridOffer(node.id, attempt, candidates.length);
    if (offer.eta < found.bestEta) {
      found.bestEta = offer.eta;
      found.best = offer.plan;
    }
  }
  return found;
}

/**
 * Evaluates every dry perimeter node as a truck→drone handoff and picks the one with the earliest
 * final delivery (truck ETA + launch prep + drone time to last stop) whose sortie passes all drone
 * safety gates. Compares against a truck-only road delivery and falls back to `hold` when neither
 * is safe.
 */
export function selectRendezvous(input: RendezvousInput): RendezvousPlan {
  const byId = new Map(input.graph.nodes.map((node) => [node.id, node]));
  const stops = input.stopIds
    .map((id) => byId.get(id))
    .filter((node): node is RoadNode => Boolean(node));
  const hold: RendezvousPlan = {
    deliveryMode: 'hold',
    rendezvousNodeId: null,
    truck: null,
    flight: null,
    stopOrder: stops.map((stop) => stop.id),
    totalEtaMin: null,
    candidatesEvaluated: 0,
  };
  const [firstStop] = stops;
  if (!firstStop) return hold;

  const candidates = input.graph.nodes.filter((node) => node.kind === 'perimeter' && node.dry);
  const hybrid = searchHybrids(input, stops, candidates);
  const roadOrder = orderStops(byId.get(input.depotId)?.position ?? firstStop.position, stops);
  const direct = truckDirect(input, roadOrder);
  if (direct && direct.etaMin < hybrid.bestEta) {
    return {
      deliveryMode: 'truck-only',
      rendezvousNodeId: null,
      truck: direct,
      flight: hybrid.firstAbort,
      stopOrder: roadOrder.map((stop) => stop.id),
      totalEtaMin: direct.etaMin,
      candidatesEvaluated: candidates.length,
    };
  }
  return (
    hybrid.best ?? { ...hold, flight: hybrid.firstAbort, candidatesEvaluated: candidates.length }
  );
}
