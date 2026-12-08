import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import { computePayloadPareto, computeWindSweep } from '@lumenair/core/core/analytics';
import { BATTERY_SWAP_MIN, planMultiSortie } from '@lumenair/core/core/relay';
import { applyStormSnapshot, simulateStormProgression } from '@lumenair/core/core/storm';
import { getScenario, resolveScenario } from '@lumenair/core/scenarios';
import { answerCommanderQuestion } from '@lumenair/server/agents/qa';
import { runSwarmStream, type StreamEvent } from '@lumenair/server/agents/stream';
import { createHandlers } from '@lumenair/server/handler';
import { handleApiRequest } from '@lumenair/server/http';

const MODELS = {
  primary: 'gemini-2.5-flash-lite',
  fallback: 'gemini-2.5-flash',
  timeoutMs: 5000,
};

describe('multi-sortie relay engine', () => {
  it('schedules consecutive battery-swap sorties to deliver deferred kits', () => {
    const scenario = getScenario('dual-clinic-triage');
    const launchNode = scenario.nodes.find((n) => n.id === 'pr-east');
    expect(launchNode).toBeDefined();
    if (!launchNode) return;

    const relay = planMultiSortie({
      scenario,
      launchNode,
      truckEtaMin: 12,
      launchPrepMin: 4,
    });
    expect(relay.sorties.length).toBeGreaterThan(1);
    expect(relay.totalDeliveredSkus.length).toBe(scenario.kits.length);
    expect(relay.remainingDeferredSkus).toEqual([]);
    const [s1, s2] = relay.sorties;
    expect(s1?.startMin).toBe(16);
    expect(s2?.startMin).toBeCloseTo((s1?.endMin ?? 0) + BATTERY_SWAP_MIN, 1);
  });

  it('aborts relay immediately when wind exceeds ceiling', () => {
    const scenario = getScenario('high-wind-abort');
    const launchNode = scenario.nodes.find((n) => n.id === 'pr-south');
    if (!launchNode) return;

    const relay = planMultiSortie({
      scenario,
      launchNode,
      truckEtaMin: 10,
      launchPrepMin: 4,
    });
    expect(relay.sorties).toEqual([]);
    expect(relay.remainingDeferredSkus.length).toBe(scenario.kits.length);
  });
});

describe('dynamic storm progression', () => {
  it('evolves floodwater and wind across rising, peak, and receding profiles', () => {
    const base = getScenario('monsoon-surge');
    const rising = applyStormSnapshot(base, 45, 'rising');
    const peak = applyStormSnapshot(base, 30, 'peak');
    const receding = applyStormSnapshot(base, 45, 'receding');

    expect(rising.wind.speedKmh).toBeGreaterThan(base.wind.speedKmh);
    expect(peak.wind.speedKmh).toBeGreaterThan(base.wind.speedKmh);
    expect(receding.wind.speedKmh).toBeLessThan(base.wind.speedKmh);
  });

  it('detects mode-shift triggers across T+0..T+60 checkpoints', () => {
    const base = getScenario('monsoon-surge');
    const checkpoints = simulateStormProgression(base, new Set(), 'rising');
    expect(checkpoints).toHaveLength(5);
    expect(checkpoints[0]?.minute).toBe(0);
    expect(checkpoints.some((c) => c.triggerReason !== null)).toBe(true);
  });
});

describe('sensitivity analytics', () => {
  it('computes wind sweep and monotonic payload Pareto frontier', () => {
    const scenario = getScenario('monsoon-surge');
    const launch = scenario.nodes.find((n) => n.id === 'pr-south')?.position;
    const stop = scenario.nodes.find((n) => n.id === 'cl-majuli')?.position;
    expect(launch && stop).toBeTruthy();
    if (!launch || !stop) return;

    const sweep = computeWindSweep(launch, [stop], scenario.drone, scenario.wind, 4.5);
    expect(sweep.length).toBe(17);
    expect(sweep.find((p) => p.windKmh === 0)?.status).toBe('ok');
    expect(sweep.find((p) => p.windKmh === 55)?.status).toBe('abort');

    const pareto = computePayloadPareto(scenario.kits, 10);
    expect(pareto).toHaveLength(10);
    for (let i = 1; i < pareto.length; i += 1) {
      expect(pareto[i]!.totalUrgency).toBeGreaterThanOrEqual(pareto[i - 1]!.totalUrgency);
    }
  });
});

describe('custom designer overrides, SSE stream, and Commander Q&A', () => {
  it('applies custom fleet, wind direction, storm, and kit overrides', () => {
    const { scenario } = resolveScenario('monsoon-surge', {
      blockedEdgeIds: [],
      windFromDeg: 90,
      droneMaxPayloadKg: 8,
      droneMaxWindKmh: 60,
      truckMaxWadingM: 0.9,
      stormMinute: 15,
      stormProfile: 'rising',
      customKits: [
        {
          sku: 'CST-01',
          name: 'Custom Blood Pack',
          weightKg: 2,
          clinicalUrgency: 99,
          destinationId: 'cl-majuli',
        },
      ],
    });
    expect(scenario.wind.fromDeg).toBe(90);
    expect(scenario.drone.maxPayloadKg).toBe(8);
    expect(scenario.drone.maxWindKmh).toBe(60);
    expect(scenario.truck.maxWadingDepthM).toBe(0.9);
    expect(scenario.kits).toHaveLength(1);
  });

  it('streams 4 agent events and a valid manifest with multi-sortie relay', async () => {
    const events: StreamEvent[] = [];
    const manifest = await runSwarmStream(
      {
        scenarioId: 'dual-clinic-triage',
        note: '',
        mode: 'demo',
        overrides: { blockedEdgeIds: [], multiSortie: true },
      },
      { client: null, models: MODELS },
      (e) => events.push(e),
    );
    expect(events.filter((e) => e.type === 'agent:start')).toHaveLength(4);
    expect(events.filter((e) => e.type === 'agent:done')).toHaveLength(4);
    expect(events.at(-1)?.type).toBe('manifest:ready');
    expect(manifest.relay?.sorties.length).toBeGreaterThan(1);
  });

  it('answers Commander Q&A in demo and live modes', async () => {
    const demo = await answerCommanderQuestion(
      {
        question: 'Why were kits deferred?',
        scenarioId: 'dual-clinic-triage',
        mode: 'demo',
        overrides: { blockedEdgeIds: [] },
      },
      { client: null, models: MODELS },
    );
    expect(demo.mode).toBe('demo');
    expect(demo.facts.length).toBeGreaterThan(3);

    const live = await answerCommanderQuestion(
      {
        question: 'Which roads are flooded?',
        scenarioId: 'monsoon-surge',
        mode: 'live',
        overrides: { blockedEdgeIds: [] },
      },
      {
        client: {
          generate: () =>
            Promise.resolve({
              text: 'Ford Bend is inundated at 1.2 m.',
              functionCalls: [],
              content: null,
              inputTokens: 10,
              outputTokens: 12,
            }),
        },
        models: MODELS,
      },
    );
    expect(live.mode).toBe('gemini');
    expect(live.answer).toContain('Ford Bend');
  });

  it('serves /api/ask and /api/dispatch/stream through handleApiRequest', async () => {
    const handlers = createHandlers({ config: { apiKey: null, models: MODELS } });
    const req = new EventEmitter() as IncomingMessage;
    req.method = 'POST';
    req.url = '/api/ask';
    req.headers = { 'content-type': 'application/json', host: 'localhost' };
    Object.defineProperty(req, 'socket', { value: { remoteAddress: '127.0.0.1' } });

    let statusCode = 0;
    let body = '';
    const res = {
      writeHead(code: number) {
        statusCode = code;
      },
      end(chunk?: string) {
        if (chunk) body += chunk;
      },
    } as unknown as ServerResponse;

    const promise = handleApiRequest(req, res, handlers);
    req.emit(
      'data',
      Buffer.from(
        JSON.stringify({
          question: 'Why did the drone abort?',
          scenarioId: 'high-wind-abort',
        }),
      ),
    );
    req.emit('end');

    const handled = await promise;
    expect(handled).toBe(true);
    expect(statusCode).toBe(200);
    expect((JSON.parse(body) as { mode: string }).mode).toBe('demo');
  });
});
