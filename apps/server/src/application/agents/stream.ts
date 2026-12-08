import { randomUUID } from 'node:crypto';
import { round } from '@lumenair/core/core/geo';
import { MissionManifestSchema } from '@lumenair/core/schemas/mission';
import { resolveScenario } from '@lumenair/core/scenarios';
import type {
  AgentTraceStep,
  DispatchRequest,
  DroneLeg,
  MissionManifest,
} from '@lumenair/core/types';
import { wrapUntrusted, type ModelClient, type ModelSettings } from '../ports.js';
import { runAgentLoop } from './agentLoop.js';
import {
  buildBriefing,
  brokerSummary,
  coordinatorSummary,
  fleetSummary,
  weatherSummary,
} from './narrative.js';
import { AGENT_SPECS } from './prompts.js';
import {
  assessWeather,
  brokerKits,
  computeRelayPlan,
  coordinateRendezvous,
  planFleet,
  type CoordinationResult,
} from './tools.js';

export type StreamEvent =
  | { type: 'agent:start'; agent: AgentTraceStep['agent'] }
  | { type: 'agent:done'; step: AgentTraceStep }
  | { type: 'manifest:ready'; manifest: MissionManifest };

interface StreamDeps {
  client: ModelClient | null;
  models: ModelSettings;
}

function resolveDroneStatus(plan: CoordinationResult['plan']): DroneLeg['status'] {
  if (plan.deliveryMode === 'hybrid' && plan.flight !== null) return 'ok';
  if (plan.flight?.status === 'abort') return 'abort';
  return 'not-required';
}

const GROUNDED = {
  km: 0,
  flightMin: 0,
  batteryUsedPct: 0,
  batteryRemainingPct: 100,
  avgGroundSpeedKmh: 0,
};

function droneLeg({ plan }: CoordinationResult): DroneLeg {
  const status = resolveDroneStatus(plan);
  const flying = status === 'ok';
  const f = flying && plan.flight ? plan.flight : GROUNDED;
  return {
    status,
    reason: plan.flight ? plan.flight.reason : null,
    launchNodeId: flying ? plan.rendezvousNodeId : null,
    stops: flying ? plan.stopOrder : [],
    km: f.km,
    flightMin: f.flightMin,
    batteryUsedPct: f.batteryUsedPct,
    batteryRemainingPct: f.batteryRemainingPct,
    avgGroundSpeedKmh: f.avgGroundSpeedKmh,
  };
}

function resolveSwarmMode(
  liveClient: ModelClient | null,
  trace: readonly AgentTraceStep[],
): MissionManifest['mode'] {
  if (liveClient === null) return 'demo';
  return trace.some((s) => s.mode === 'fallback') ? 'fallback' : 'gemini';
}

/** Runs the 4-agent swarm and emits SSE-ready progress events as each agent finishes. */
export async function runSwarmStream(
  request: DispatchRequest,
  deps: StreamDeps,
  emit: (event: StreamEvent) => void,
): Promise<MissionManifest> {
  const ctx = resolveScenario(request.scenarioId, request.overrides);
  const { scenario } = ctx;
  const [weatherSpec, fleetSpec, brokerSpec, coordSpec] = AGENT_SPECS;

  const t0 = performance.now();
  const weather = assessWeather(ctx);
  const fleet = planFleet(ctx);
  const broker = brokerKits(ctx);
  const coord = coordinateRendezvous(ctx, broker);
  const baseMs = round((performance.now() - t0) / 4, 2);

  const items = [
    { spec: weatherSpec, result: weather, summary: weatherSummary(weather) },
    { spec: fleetSpec, result: fleet, summary: fleetSummary(fleet, scenario) },
    { spec: brokerSpec, result: broker, summary: brokerSummary(broker, scenario.kits.length) },
    { spec: coordSpec, result: coord.plan, summary: coordinatorSummary(coord, scenario) },
  ];

  const liveClient = request.mode === 'live' ? deps.client : null;
  const wrapped = wrapUntrusted(request.note);

  const trace: AgentTraceStep[] = await Promise.all(
    items.map(async (item) => {
      emit({ type: 'agent:start', agent: item.spec.name });
      const start = performance.now();
      const narration = liveClient
        ? await runAgentLoop(liveClient, deps.models, item.spec, item.result, wrapped)
        : null;
      const step: AgentTraceStep = {
        agent: item.spec.name,
        tool: item.spec.tool,
        durationMs: round(baseMs + (narration ? performance.now() - start : 0), 2),
        status: item.summary.status,
        mode: narration ? narration.mode : 'demo',
        summary: item.summary.summary,
        note: narration?.note ?? '',
        tokens: { input: narration?.inputTokens ?? 0, output: narration?.outputTokens ?? 0 },
      };
      emit({ type: 'agent:done', step });
      return step;
    }),
  );

  const mode = resolveSwarmMode(liveClient, trace);
  const relay = request.overrides.multiSortie ? computeRelayPlan(scenario, coord.plan) : undefined;
  const manifest = MissionManifestSchema.parse({
    missionId: `MSN-${randomUUID().slice(0, 8).toUpperCase()}`,
    scenarioId: scenario.id,
    generatedAt: new Date().toISOString(),
    mode,
    deliveryMode: coord.plan.deliveryMode,
    rendezvousNodeId: coord.plan.rendezvousNodeId,
    totalEtaMin: relay ? relay.totalRelayEtaMin : coord.plan.totalEtaMin,
    truck: coord.plan.truck,
    drone: droneLeg(coord),
    allocation: coord.allocation,
    ...(relay ? { relay } : {}),
    conditions: {
      windKmh: scenario.wind.speedKmh,
      windFromDeg: scenario.wind.fromDeg,
      blockedEdgeIds: [...ctx.blocked],
    },
    briefing: buildBriefing(coord, scenario),
    trace,
  });
  emit({ type: 'manifest:ready', manifest });
  return manifest;
}
