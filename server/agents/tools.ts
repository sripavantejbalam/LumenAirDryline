import { allocateKits } from '../../shared/core/allocation.js';
import { isEdgePassable, findRoute } from '../../shared/core/routing.js';
import {
  orderStops,
  selectRendezvous,
  truckDirect,
  type RendezvousPlan,
} from '../../shared/core/rendezvous.js';
import type { Allocation, MedicalKit, Scenario } from '../../shared/types.js';

/** Inputs shared by every agent tool: the resolved scenario and operator road blockages. */
interface SwarmContext {
  scenario: Scenario;
  blocked: ReadonlySet<string>;
}

export interface WeatherAssessment {
  windKmh: number;
  windFromDeg: number;
  droneMaxWindKmh: number;
  droneWindOk: boolean;
  maxFloodDepthM: number;
  closedEdgeIds: string[];
}

export interface FleetStatus {
  truckId: string;
  maxWadingDepthM: number;
  perimeters: { nodeId: string; km: number; etaMin: number; floodRisk: number }[];
}

export interface CoordinationResult {
  plan: RendezvousPlan;
  allocation: Allocation;
}

const uniqueDestinations = (kits: readonly MedicalKit[]): string[] => [
  ...new Set(kits.map((k) => k.destinationId)),
];

/** Agent 1 tool — wind ceiling check and flood/road-closure survey (pure). */
export function assessWeather({ scenario, blocked }: SwarmContext): WeatherAssessment {
  return {
    windKmh: scenario.wind.speedKmh,
    windFromDeg: scenario.wind.fromDeg,
    droneMaxWindKmh: scenario.drone.maxWindKmh,
    droneWindOk: scenario.wind.speedKmh <= scenario.drone.maxWindKmh,
    maxFloodDepthM: Math.max(0, ...scenario.edges.map((e) => e.floodDepthM)),
    closedEdgeIds: scenario.edges
      .filter((e) => !isEdgePassable(e, scenario.truck, blocked))
      .map((e) => e.id),
  };
}

/** Agent 2 tool — flood-weighted A* from the depot to every dry perimeter handoff node. */
export function planFleet({ scenario, blocked }: SwarmContext): FleetStatus {
  const perimeters = scenario.nodes
    .filter((n) => n.kind === 'perimeter' && n.dry)
    .flatMap((n) => {
      const route = findRoute(scenario, scenario.depotId, n.id, scenario.truck, blocked);
      return route
        ? [{ nodeId: n.id, km: route.km, etaMin: route.etaMin, floodRisk: route.floodRisk }]
        : [];
    });
  return {
    truckId: scenario.truck.id,
    maxWadingDepthM: scenario.truck.maxWadingDepthM,
    perimeters,
  };
}

/** Agent 3 tool — exact 0/1 knapsack over the drone payload limit. */
export function brokerKits({ scenario }: SwarmContext): Allocation {
  return allocateKits(scenario.kits, scenario.drone.maxPayloadKg);
}

/**
 * Agent 4 tool — chooses the dry handoff node and delivery mode. When air ops are unsafe and the
 * road is open, the manifest is re-optimised against truck capacity for road-reachable clinics.
 */
export function coordinateRendezvous(
  ctx: SwarmContext,
  droneAllocation: Allocation,
): CoordinationResult {
  const { scenario, blocked } = ctx;
  const input = {
    graph: scenario,
    depotId: scenario.depotId,
    truck: scenario.truck,
    drone: scenario.drone,
    wind: scenario.wind,
    blocked,
    stopIds: uniqueDestinations(droneAllocation.selected),
    payloadKg: droneAllocation.totalWeightKg,
  };
  const plan = selectRendezvous(input);
  if (plan.deliveryMode === 'hybrid') return { plan, allocation: droneAllocation };
  if (plan.deliveryMode === 'hold') {
    return { plan, allocation: { ...allocateKits([], 0), deferred: [...scenario.kits] } };
  }

  const reachable = new Set(
    uniqueDestinations(scenario.kits).filter(
      (id) => findRoute(scenario, scenario.depotId, id, scenario.truck, blocked) !== null,
    ),
  );
  const roadKits = scenario.kits.filter((k) => reachable.has(k.destinationId));
  const roadAllocation = allocateKits(roadKits, scenario.truck.maxPayloadKg);
  const allocation = {
    ...roadAllocation,
    deferred: [
      ...roadAllocation.deferred,
      ...scenario.kits.filter((k) => !reachable.has(k.destinationId)),
    ],
  };
  const byId = new Map(scenario.nodes.map((n) => [n.id, n]));
  const depot = byId.get(scenario.depotId);
  const stops = uniqueDestinations(allocation.selected).flatMap((id) => byId.get(id) ?? []);
  const order = depot ? orderStops(depot.position, stops) : stops;
  const truck = truckDirect(input, order) ?? plan.truck;
  return {
    plan: { ...plan, truck, stopOrder: order.map((s) => s.id), totalEtaMin: truck?.etaMin ?? null },
    allocation,
  };
}
