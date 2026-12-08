import { randomUUID } from 'node:crypto';
import { round } from '../../shared/core/geo.js';
import { MissionManifestSchema } from '../../shared/schemas/mission.js';
import { resolveScenario } from '../../shared/scenarios/index.js';
import type {
  AgentTraceStep,
  DispatchRequest,
  DroneLeg,
  MissionManifest,
} from '../../shared/types.js';
import { wrapUntrusted } from '../security.js';
import { runAgentLoop, type AgentLoopResult } from './agentLoop.js';
import type { ModelClient, ModelSettings } from './gemini.js';
import {
  buildBriefing,
  brokerSummary,
  coordinatorSummary,
  fleetSummary,
  weatherSummary,
  type StepSummary,
} from './narrative.js';
import { AGENT_SPECS, type AgentSpec } from './prompts.js';
import {
  assessWeather,
  brokerKits,
  coordinateRendezvous,
  planFleet,
  type CoordinationResult,
} from './tools.js';

interface SwarmDeps {
  client: ModelClient | null;
  models: ModelSettings;
}

interface DeterministicStep {
  spec: AgentSpec;
  result: unknown;
  ms: number;
  summary: StepSummary;
}

function timed<T>(fn: () => T): { value: T; ms: number } {
  const start = performance.now();
  const value = fn();
  return { value, ms: performance.now() - start };
}

function droneLeg({ plan }: CoordinationResult): DroneLeg {
  const hybrid = plan.deliveryMode === 'hybrid' && plan.flight !== null;
  const flight = hybrid ? plan.flight : null;
  return {
    status: hybrid ? 'ok' : plan.flight?.status === 'abort' ? 'abort' : 'not-required',
    reason: plan.flight?.reason ?? null,
    launchNodeId: hybrid ? plan.rendezvousNodeId : null,
    stops: hybrid ? plan.stopOrder : [],
    km: flight?.km ?? 0,
    flightMin: flight?.flightMin ?? 0,
    batteryUsedPct: flight?.batteryUsedPct ?? 0,
    batteryRemainingPct: flight?.batteryRemainingPct ?? 100,
    avgGroundSpeedKmh: flight?.avgGroundSpeedKmh ?? 0,
  };
}

/** Runs every agent's narration loop concurrently; total latency is the slowest agent, not the sum. */
async function narrate(
  steps: readonly DeterministicStep[],
  client: ModelClient,
  models: ModelSettings,
  note: string,
): Promise<{ result: AgentLoopResult; ms: number }[]> {
  const wrapped = wrapUntrusted(note);
  return Promise.all(
    steps.map(async (step) => {
      const start = performance.now();
      const result = await runAgentLoop(client, models, step.spec, step.result, wrapped);
      return { result, ms: performance.now() - start };
    }),
  );
}

/**
 * Runs the 4-agent swarm. All routing, ETA, battery, wind-abort and payload numbers come from the
 * deterministic `shared/core` engines; in live mode each agent additionally runs a bounded Gemini
 * tool-calling loop (in parallel) that may only narrate its tool's result.
 */
export async function runSwarm(
  request: DispatchRequest,
  deps: SwarmDeps,
): Promise<MissionManifest> {
  const ctx = resolveScenario(request.scenarioId, request.overrides);
  const { scenario } = ctx;
  const weather = timed(() => assessWeather(ctx));
  const fleet = timed(() => planFleet(ctx));
  const broker = timed(() => brokerKits(ctx));
  const coord = timed(() => coordinateRendezvous(ctx, broker.value));
  const [weatherSpec, fleetSpec, brokerSpec, coordSpec] = AGENT_SPECS;

  const steps: DeterministicStep[] = [
    {
      spec: weatherSpec,
      result: weather.value,
      ms: weather.ms,
      summary: weatherSummary(weather.value),
    },
    {
      spec: fleetSpec,
      result: fleet.value,
      ms: fleet.ms,
      summary: fleetSummary(fleet.value, scenario),
    },
    {
      spec: brokerSpec,
      result: broker.value,
      ms: broker.ms,
      summary: brokerSummary(broker.value, scenario.kits.length),
    },
    {
      spec: coordSpec,
      result: coord.value.plan,
      ms: coord.ms,
      summary: coordinatorSummary(coord.value, scenario),
    },
  ];

  const liveClient = request.mode === 'live' ? deps.client : null;
  const live = liveClient !== null;
  const narrations = liveClient
    ? await narrate(steps, liveClient, deps.models, request.note)
    : null;

  const trace: AgentTraceStep[] = steps.map((step, i) => {
    const narration = narrations?.[i];
    return {
      agent: step.spec.name,
      tool: step.spec.tool,
      durationMs: round(step.ms + (narration?.ms ?? 0), 2),
      status: step.summary.status,
      mode: narration ? narration.result.mode : 'demo',
      summary: step.summary.summary,
      note: narration?.result.note ?? '',
      tokens: {
        input: narration?.result.inputTokens ?? 0,
        output: narration?.result.outputTokens ?? 0,
      },
    };
  });

  const mode = !live ? 'demo' : trace.some((t) => t.mode === 'fallback') ? 'fallback' : 'gemini';
  const { plan, allocation } = coord.value;
  const manifest: MissionManifest = {
    missionId: `MSN-${randomUUID().slice(0, 8).toUpperCase()}`,
    scenarioId: scenario.id,
    generatedAt: new Date().toISOString(),
    mode,
    deliveryMode: plan.deliveryMode,
    rendezvousNodeId: plan.rendezvousNodeId,
    totalEtaMin: plan.totalEtaMin,
    truck: plan.truck,
    drone: droneLeg(coord.value),
    allocation,
    conditions: {
      windKmh: scenario.wind.speedKmh,
      windFromDeg: scenario.wind.fromDeg,
      blockedEdgeIds: [...ctx.blocked],
    },
    briefing: buildBriefing(coord.value, scenario),
    trace,
  };
  return MissionManifestSchema.parse(manifest);
}
