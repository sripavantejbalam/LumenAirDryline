import { nodeNameOr } from '@lumenair/core/core/names';
import type { Allocation, Scenario } from '@lumenair/core/types';
import type { CoordinationResult, FleetStatus, WeatherAssessment } from './tools.js';

type Status = 'ok' | 'warning' | 'error';

export interface StepSummary {
  status: Status;
  summary: string;
}

const nameOf = (scenario: Scenario, id: string | null): string =>
  nodeNameOr(scenario.nodes, id, 'n/a');

/** Deterministic one-line summary of the weather assessment. */
export function weatherSummary(w: WeatherAssessment): StepSummary {
  const verdict = w.droneWindOk
    ? `within the ${w.droneMaxWindKmh} km/h drone ceiling`
    : `EXCEEDS the ${w.droneMaxWindKmh} km/h drone ceiling — air ops abort`;
  return {
    status: w.droneWindOk ? 'ok' : 'warning',
    summary: `Wind ${w.windKmh} km/h from ${w.windFromDeg}° ${verdict}. ${w.closedEdgeIds.length} road segment(s) closed to trucks; peak flood depth ${w.maxFloodDepthM} m.`,
  };
}

/** Deterministic one-line summary of truck reachability. */
export function fleetSummary(f: FleetStatus, scenario: Scenario): StepSummary {
  const [first, ...rest] = f.perimeters;
  if (!first) {
    return { status: 'warning', summary: `${f.truckId} cannot reach any dry perimeter node.` };
  }
  const fastest = rest.reduce((min, p) => (p.etaMin < min.etaMin ? p : min), first);
  return {
    status: 'ok',
    summary: `${f.truckId} (wading ≤ ${f.maxWadingDepthM} m) reaches ${f.perimeters.length} dry perimeter node(s); fastest is ${nameOf(scenario, fastest.nodeId)} in ${fastest.etaMin} min.`,
  };
}

/** Deterministic one-line summary of the knapsack result. */
export function brokerSummary(a: Allocation, total: number): StepSummary {
  return {
    status: a.deferred.length > 0 ? 'warning' : 'ok',
    summary: `Loaded ${a.selected.length}/${total} kits: ${a.totalWeightKg} of ${a.capacityKg} kg, clinical urgency ${a.totalUrgency}. Deferred ${a.deferred.length}.`,
  };
}

/** Deterministic one-line summary of the rendezvous decision. */
export function coordinatorSummary(c: CoordinationResult, scenario: Scenario): StepSummary {
  const { plan } = c;
  const stops = plan.stopOrder.map((id) => nameOf(scenario, id)).join(' → ');
  if (plan.deliveryMode === 'hybrid') {
    return {
      status: 'ok',
      summary: `Hybrid: truck to ${nameOf(scenario, plan.rendezvousNodeId)}, drone to ${stops}. Battery ${plan.flight?.batteryRemainingPct}% on return; delivery ETA ${plan.totalEtaMin} min.`,
    };
  }
  if (plan.deliveryMode === 'truck-only') {
    return {
      status: 'warning',
      summary: `Drone ${plan.flight?.reason ?? 'not used'}; truck-only road delivery to ${stops}, ETA ${plan.totalEtaMin} min.`,
    };
  }
  return {
    status: 'error',
    summary: `HOLD: no safe road or air corridor (${plan.flight?.reason ?? 'no reachable handoff'}). Kits stay at depot.`,
  };
}

/** Deterministic mission briefing headline (numbers come only from the core engines). */
export function buildBriefing(c: CoordinationResult, scenario: Scenario): string {
  return `${scenario.title}: ${coordinatorSummary(c, scenario).summary} ${c.allocation.selected.length} kit(s), urgency ${c.allocation.totalUrgency}.`;
}
