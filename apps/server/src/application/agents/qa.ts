import { AskResponseSchema } from '@lumenair/core/schemas/mission';
import { resolveScenario } from '@lumenair/core/scenarios';
import type { AskRequest, AskResponse, Scenario } from '@lumenair/core/types';
import { wrapUntrusted, type ModelClient, type ModelSettings } from '../ports.js';
import {
  assessWeather,
  brokerKits,
  computeRelayPlan,
  coordinateRendezvous,
  planFleet,
} from './tools.js';

interface QaDeps {
  client: ModelClient | null;
  models: ModelSettings;
}

function buildGroundedFacts(request: AskRequest): { scenario: Scenario; facts: string[] } {
  const ctx = resolveScenario(request.scenarioId, request.overrides);
  const { scenario } = ctx;
  const weather = assessWeather(ctx);
  const fleet = planFleet(ctx);
  const broker = brokerKits(ctx);
  const coord = coordinateRendezvous(ctx, broker);
  const relay = request.overrides.multiSortie ? computeRelayPlan(scenario, coord.plan) : undefined;
  const { plan, allocation } = coord;

  const facts: string[] = [
    `Scenario: ${scenario.title} (${scenario.id})`,
    `Wind: ${weather.windKmh} km/h from ${weather.windFromDeg}° (drone ceiling ${weather.droneMaxWindKmh} km/h)`,
    `Max flood depth: ${weather.maxFloodDepthM} m; closed roads: ${weather.closedEdgeIds.join(', ') || 'none'}`,
    `Delivery mode: ${plan.deliveryMode}${plan.rendezvousNodeId ? ` via ${plan.rendezvousNodeId}` : ''}`,
    `Total ETA: ${plan.totalEtaMin !== null ? `${plan.totalEtaMin} min` : 'held'}`,
    `Reachable dry perimeters: ${fleet.perimeters.map((p) => `${p.nodeId} (${p.etaMin} min)`).join(', ') || 'none'}`,
    `Loaded kits (${allocation.totalWeightKg}/${allocation.capacityKg} kg, urgency ${allocation.totalUrgency}): ${allocation.selected.map((k) => k.sku).join(', ') || 'none'}`,
    `Deferred kits: ${allocation.deferred.map((k) => `${k.sku} (${k.weightKg} kg, urgency ${k.clinicalUrgency})`).join(', ') || 'none'}`,
  ];

  if (plan.flight) {
    facts.push(
      `Drone sortie: ${plan.flight.status}${plan.flight.reason ? ` (${plan.flight.reason})` : ''}, ${plan.flight.km} km, ${plan.flight.batteryUsedPct}% battery used, ${plan.flight.batteryRemainingPct}% remaining`,
    );
  }
  if (relay) {
    facts.push(
      `Multi-sortie relay: ${relay.sorties.length} sorties, ${relay.totalDeliveredSkus.length} kits delivered, total relay ETA ${relay.totalRelayEtaMin} min`,
    );
  }
  return { scenario, facts };
}

const ANSWER_RULES: { keys: string[]; format: (facts: readonly string[]) => string }[] = [
  {
    keys: ['defer', 'left', 'kit', 'payload'],
    format: (f) =>
      `${f[6] ?? ''}. ${f[7] ?? ''}. Enable Multi-Sortie Relay in the Mission Designer to schedule follow-up sorties.`,
  },
  {
    keys: ['wind', 'abort', 'drone', 'battery'],
    format: (f) => `${f[1] ?? ''}. ${f[8] ?? f[3] ?? ''}.`,
  },
  {
    keys: ['road', 'flood', 'truck', 'route'],
    format: (f) => `${f[2] ?? ''}. ${f[5] ?? ''}. ${f[3] ?? ''} (ETA: ${f[4] ?? ''}).`,
  },
  {
    keys: ['sortie', 'relay'],
    format: (f) => f[9] ?? `${f[3] ?? ''}. ${f[7] ?? ''}.`,
  },
];

function deterministicAnswer(question: string, facts: readonly string[]): string {
  const q = question.toLowerCase();
  const matched = ANSWER_RULES.find((rule) => rule.keys.some((k) => q.includes(k)));
  if (matched) return matched.format(facts);
  return `${facts[3] ?? ''} — ${facts[4] ?? ''}. ${facts[6] ?? ''}. ${facts[1] ?? ''}.`;
}

/** Answers operator follow-up questions grounded strictly in deterministic swarm outputs. */
export async function answerCommanderQuestion(
  request: AskRequest,
  deps: QaDeps,
): Promise<AskResponse> {
  const { facts } = buildGroundedFacts(request);
  const fallback = deterministicAnswer(request.question, facts);
  const liveClient = request.mode === 'live' ? deps.client : null;

  if (!liveClient) {
    return AskResponseSchema.parse({ answer: fallback, mode: 'demo', facts });
  }

  try {
    const prompt = [
      'You are the LumenAir & Dryline Mission Commander.',
      'Answer the operator question using ONLY the verified telemetry facts below.',
      'Be concise (2-3 sentences). Never invent numbers.',
      `Facts:\n${facts.map((f) => `- ${f}`).join('\n')}`,
      `Operator question: ${wrapUntrusted(request.question)}`,
    ].join('\n\n');

    const res = await liveClient.generate({
      model: deps.models.primary,
      systemInstruction:
        'You are the LumenAir & Dryline Mission Commander. Answer in 2-3 concise sentences using ONLY the provided telemetry facts.',
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      tools: [],
      signal: AbortSignal.timeout(10_000),
    });
    const text = res.text.trim();
    if (!text) return AskResponseSchema.parse({ answer: fallback, mode: 'fallback', facts });
    return AskResponseSchema.parse({ answer: text, mode: 'gemini', facts });
  } catch {
    return AskResponseSchema.parse({ answer: fallback, mode: 'fallback', facts });
  }
}
