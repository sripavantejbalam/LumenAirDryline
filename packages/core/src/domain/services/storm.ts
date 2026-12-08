import type { RoadEdge, Scenario, StormProfile } from '../types.js';
import { round } from './geo.js';
import { selectRendezvous } from './rendezvous.js';

export const STORM_CHECKPOINTS = [0, 15, 30, 45, 60] as const;

export interface StormCheckpoint {
  minute: number;
  windKmh: number;
  maxFloodM: number;
  deliveryMode: 'hybrid' | 'truck-only' | 'hold';
  totalEtaMin: number | null;
  triggerReason: string | null;
}

function floodDelta(minute: number, profile: StormProfile): number {
  if (profile === 'rising') return 0.008 * minute;
  if (profile === 'peak') return 0.25 * Math.sin((minute / 60) * Math.PI);
  return -0.01 * minute;
}

function evolveEdge(edge: RoadEdge, minute: number, profile: StormProfile): RoadEdge {
  if (edge.floodDepthM <= 0 && !edge.impassable) return edge;
  const nextDepth = Math.max(0.05, round(edge.floodDepthM + floodDelta(minute, profile), 2));
  const impassable = profile === 'receding' ? nextDepth > 0.9 : edge.impassable || nextDepth >= 1.0;
  return { ...edge, floodDepthM: nextDepth, impassable };
}

function windDelta(minute: number, profile: StormProfile): number {
  if (profile === 'rising') return 0.38 * minute;
  if (profile === 'peak') return 12 * Math.sin((minute / 60) * Math.PI);
  return -0.35 * minute;
}

function evolveWind(baseKmh: number, minute: number, profile: StormProfile): number {
  return Math.max(5, Math.min(150, round(baseKmh + windDelta(minute, profile), 1)));
}

/** Applies a deterministic storm-progression snapshot at `minute` (0..60) to a scenario. */
export function applyStormSnapshot(
  scenario: Scenario,
  minute: number,
  profile: StormProfile,
): Scenario {
  if (minute <= 0) return scenario;
  const clamped = Math.max(0, Math.min(60, minute));
  const edges = scenario.edges.map((e) => evolveEdge(e, clamped, profile));
  const windSpeed = evolveWind(scenario.wind.speedKmh, clamped, profile);
  return {
    ...scenario,
    edges,
    wind: { ...scenario.wind, speedKmh: windSpeed },
  };
}

function describeTransition(
  prevMode: StormCheckpoint['deliveryMode'] | null,
  nextMode: StormCheckpoint['deliveryMode'],
  windKmh: number,
  maxWindKmh: number,
  maxFloodM: number,
): string | null {
  if (prevMode === null || prevMode === nextMode) return null;
  if (nextMode === 'truck-only' && windKmh > maxWindKmh) {
    return `Wind ${windKmh} km/h exceeded ${maxWindKmh} km/h drone ceiling — switched to truck-only`;
  }
  if (nextMode === 'hold') {
    return `Flood ${maxFloodM} m & wind ${windKmh} km/h cut all corridors — mission held`;
  }
  if (nextMode === 'hybrid' && prevMode !== 'hybrid') {
    return `Conditions cleared (${windKmh} km/h wind) — hybrid drone handoff restored`;
  }
  return `Mode shifted ${prevMode} → ${nextMode}`;
}

/** Simulates T+0..T+60 min storm evolution and detects mode-shift triggers. */
export function simulateStormProgression(
  baseScenario: Scenario,
  blocked: ReadonlySet<string>,
  profile: StormProfile,
): StormCheckpoint[] {
  const stopIds = [...new Set(baseScenario.kits.map((k) => k.destinationId))];
  const checkpoints: StormCheckpoint[] = [];
  let prevMode: StormCheckpoint['deliveryMode'] | null = null;

  for (const minute of STORM_CHECKPOINTS) {
    const snap = applyStormSnapshot(baseScenario, minute, profile);
    const plan = selectRendezvous({
      graph: snap,
      depotId: snap.depotId,
      truck: snap.truck,
      drone: snap.drone,
      wind: snap.wind,
      blocked,
      stopIds,
      payloadKg: Math.min(snap.drone.maxPayloadKg, 5),
    });
    const maxFloodM = Math.max(...snap.edges.map((e) => e.floodDepthM));
    const triggerReason = describeTransition(
      prevMode,
      plan.deliveryMode,
      snap.wind.speedKmh,
      snap.drone.maxWindKmh,
      maxFloodM,
    );
    checkpoints.push({
      minute,
      windKmh: snap.wind.speedKmh,
      maxFloodM,
      deliveryMode: plan.deliveryMode,
      totalEtaMin: plan.totalEtaMin,
      triggerReason,
    });
    prevMode = plan.deliveryMode;
  }

  return checkpoints;
}
