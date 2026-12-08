import type { MedicalKit, RelayPlan, RoadNode, Scenario, SortieLeg } from '../types.js';
import { allocateKits } from './allocation.js';
import { planFlight } from './dronePhysics.js';
import { round } from './geo.js';
import { orderStops } from './rendezvous.js';

/** Minutes required at the dry perimeter to swap drone battery and reload medical kits. */
export const BATTERY_SWAP_MIN = 3;

/** Safety cap on consecutive sorties from a single truck handoff. */
export const MAX_SORTIES = 5;

export interface RelayInput {
  scenario: Scenario;
  launchNode: RoadNode;
  truckEtaMin: number;
  launchPrepMin: number;
  maxSorties?: number;
}

function uniqueDestinations(
  kits: readonly MedicalKit[],
  byId: ReadonlyMap<string, RoadNode>,
): RoadNode[] {
  const seen = new Set<string>();
  const nodes: RoadNode[] = [];
  for (const kit of kits) {
    if (seen.has(kit.destinationId)) continue;
    const node = byId.get(kit.destinationId);
    if (!node) continue;
    seen.add(kit.destinationId);
    nodes.push(node);
  }
  return nodes;
}

/**
 * Schedules back-to-back drone sorties from the dry perimeter handoff node, swapping batteries
 * between flights until all kits are delivered, no remaining kit fits, or a sortie aborts.
 */
export function planMultiSortie(input: RelayInput): RelayPlan {
  const { scenario, launchNode, truckEtaMin, launchPrepMin } = input;
  const maxSorties = input.maxSorties ?? MAX_SORTIES;
  const byId = new Map(scenario.nodes.map((n) => [n.id, n]));

  let remaining = [...scenario.kits];
  let cursorMin = round(truckEtaMin + launchPrepMin);
  const sorties: SortieLeg[] = [];
  const totalDeliveredSkus: string[] = [];
  let totalFlightMin = 0;
  let totalUrgency = 0;

  for (let n = 1; n <= maxSorties && remaining.length > 0; n += 1) {
    const alloc = allocateKits(remaining, scenario.drone.maxPayloadKg);
    if (alloc.selected.length === 0) break;

    const stopNodes = uniqueDestinations(alloc.selected, byId);
    const ordered = orderStops(launchNode.position, stopNodes);
    const flight = planFlight(
      launchNode.position,
      ordered.map((s) => s.position),
      scenario.drone,
      scenario.wind,
      alloc.totalWeightKg,
    );
    if (flight.status !== 'ok') break;

    const startMin = round(cursorMin);
    const endMin = round(startMin + flight.flightMin);
    const skus = alloc.selected.map((k) => k.sku);
    sorties.push({
      sortieNumber: n,
      stops: ordered.map((s) => s.id),
      selectedSkus: skus,
      weightKg: alloc.totalWeightKg,
      urgency: alloc.totalUrgency,
      km: flight.km,
      flightMin: flight.flightMin,
      batteryUsedPct: flight.batteryUsedPct,
      batteryRemainingPct: flight.batteryRemainingPct,
      startMin,
      endMin,
    });

    totalDeliveredSkus.push(...skus);
    totalFlightMin = round(totalFlightMin + flight.flightMin);
    totalUrgency += alloc.totalUrgency;
    const deliveredSet = new Set(skus);
    remaining = remaining.filter((k) => !deliveredSet.has(k.sku));
    cursorMin = round(endMin + BATTERY_SWAP_MIN);
  }

  const lastSortie = sorties.at(-1);
  return {
    sorties,
    totalDeliveredSkus,
    remainingDeferredSkus: remaining.map((k) => k.sku),
    totalFlightMin,
    totalRelayEtaMin: lastSortie ? lastSortie.endMin : round(truckEtaMin),
    totalUrgency,
  };
}
