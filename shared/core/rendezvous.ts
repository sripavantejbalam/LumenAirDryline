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
    remaining.forEach((n, i) => {
      const km = haversineKm(cursor, n.position);
      if (km < bestKm) {
        bestKm = km;
        bestIdx = i;
      }
    });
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

/**
 * Evaluates every dry perimeter node as a truck→drone handoff and picks the one with the earliest
 * final delivery (truck ETA + launch prep + drone time to last stop) whose sortie passes all drone
 * safety gates. Compares against a truck-only road delivery and falls back to `hold` when neither
 * is safe.
 */
export function selectRendezvous(input: RendezvousInput): RendezvousPlan {
  const byId = new Map(input.graph.nodes.map((n) => [n.id, n]));
  const stops = input.stopIds.map((id) => byId.get(id)).filter((n): n is RoadNode => Boolean(n));
  const hold: RendezvousPlan = {
    deliveryMode: 'hold',
    rendezvousNodeId: null,
    truck: null,
    flight: null,
    stopOrder: stops.map((s) => s.id),
    totalEtaMin: null,
    candidatesEvaluated: 0,
  };
  const [firstStop] = stops;
  if (!firstStop) return hold;

  const candidates = input.graph.nodes.filter((n) => n.kind === 'perimeter' && n.dry);
  let best: RendezvousPlan | null = null;
  let bestEta = Infinity;
  let firstAbort: FlightPlan | null = null;
  for (const node of candidates) {
    const road = findRoute(input.graph, input.depotId, node.id, input.truck, input.blocked);
    if (!road) continue;
    const order = orderStops(node.position, stops);
    const flight = planFlight(
      node.position,
      order.map((s) => s.position),
      input.drone,
      input.wind,
      input.payloadKg,
    );
    if (flight.status === 'abort') {
      firstAbort ??= flight;
      continue;
    }
    const total = round(road.etaMin + LAUNCH_PREP_MIN + flight.deliveryMin);
    if (total < bestEta) {
      bestEta = total;
      best = {
        deliveryMode: 'hybrid',
        rendezvousNodeId: node.id,
        truck: road,
        flight,
        stopOrder: order.map((s) => s.id),
        totalEtaMin: total,
        candidatesEvaluated: candidates.length,
      };
    }
  }

  const roadOrder = orderStops(byId.get(input.depotId)?.position ?? firstStop.position, stops);
  const direct = truckDirect(input, roadOrder);
  if (direct && direct.etaMin < bestEta) {
    return {
      deliveryMode: 'truck-only',
      rendezvousNodeId: null,
      truck: direct,
      flight: firstAbort,
      stopOrder: roadOrder.map((s) => s.id),
      totalEtaMin: direct.etaMin,
      candidatesEvaluated: candidates.length,
    };
  }
  return best ?? { ...hold, flight: firstAbort, candidatesEvaluated: candidates.length };
}
