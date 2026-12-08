import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import { getScenario } from '@lumenair/core/scenarios';
import { simulateStormProgression } from '@lumenair/core/core/storm';
import { answerCommanderQuestion } from '@lumenair/server/agents/qa';
import { readConfig } from '@lumenair/server/config';
import { createHandlers } from '@lumenair/server/handler';
import { handleApiRequest } from '@lumenair/server/http';
import type { ModelClient } from '@lumenair/server/ports';
import { postAsk } from '@lumenair/web/lib/api';
import askHandler from '../api/ask';
import { reply } from './mockModel';

describe('ask adapter & QA live fallback', () => {
  it('handles Vercel /api/ask GET 405, POST 200, and invalid body 400', async () => {
    const mockRes = () => {
      const headers = new Map<string, string>();
      const out = { statusCode: 200, payload: undefined as unknown };
      const res = {
        setHeader: (k: string, v: string) => {
          headers.set(k.toLowerCase(), v);
        },
        status: (code: number) => {
          out.statusCode = code;
          return res;
        },
        json: (data: unknown) => {
          out.payload = data;
        },
      };
      return { res, headers, out };
    };

    const r1 = mockRes();
    await askHandler({ method: 'GET', headers: {} }, r1.res);
    expect(r1.out.statusCode).toBe(405);

    const r2 = mockRes();
    await askHandler(
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: { question: 'Why?', scenarioId: 'monsoon-surge', mode: 'demo', overrides: {} },
      },
      r2.res,
    );
    expect(r2.out.statusCode).toBe(200);

    const r3 = mockRes();
    await askHandler(
      {
        method: 'POST',
        headers: {},
        get body(): unknown {
          throw new Error('bad json');
        },
      },
      r3.res,
    );
    expect(r3.out.statusCode).toBe(400);
  });

  it('answers via Gemini in live mode and falls back when empty or throwing', async () => {
    const models = { primary: 'gemini-test', fallback: 'gemini-fallback', timeoutMs: 5000 };
    const baseReq = {
      question: 'What is the relay plan?',
      scenarioId: 'monsoon-surge' as const,
      mode: 'live' as const,
      overrides: { blockedEdgeIds: [], multiSortie: true },
    };

    const okClient: ModelClient = {
      generate: async () => Promise.resolve(reply({ text: 'Two sorties scheduled.' })),
    };
    const ok = await answerCommanderQuestion(baseReq, { client: okClient, models });
    expect(ok.mode).toBe('gemini');

    const emptyClient: ModelClient = {
      generate: async () => Promise.resolve(reply({ text: '   ' })),
    };
    const empty = await answerCommanderQuestion(baseReq, { client: emptyClient, models });
    expect(empty.mode).toBe('fallback');

    const failClient: ModelClient = {
      generate: async () => Promise.reject(new Error('timeout')),
    };
    const failed = await answerCommanderQuestion(baseReq, { client: failClient, models });
    expect(failed.mode).toBe('fallback');
  });

  it('streams swarm steps and handles handler.dispatchStream validation + postAsk errors', async () => {
    const handlers = createHandlers();
    const events: string[] = [];
    const ok = await handlers.dispatchStream(
      { scenarioId: 'monsoon-surge', note: '', mode: 'demo', overrides: { blockedEdgeIds: [] } },
      { ip: 's-ok', bodyBytes: 100 },
      (ev) => events.push(ev.type),
    );
    expect(ok.status).toBe(200);
    expect(events).toContain('agent:start');

    const bad = await handlers.dispatchStream(
      { scenarioId: 'invalid' },
      { ip: 's-bad', bodyBytes: 10 },
      () => undefined,
    );
    expect(bad.status).toBe(400);

    const origFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      Promise.resolve(Response.json({ error: 'Boom', requestId: '1234567890' }, { status: 500 }));
    await expect(
      postAsk({
        question: 'Why?',
        scenarioId: 'monsoon-surge',
        mode: 'demo',
        overrides: { blockedEdgeIds: [] },
      }),
    ).rejects.toThrow(/Boom/);
    globalThis.fetch = origFetch;

    const server = createServer((req, res) => void handleApiRequest(req, res, handlers));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (addr && typeof addr === 'object') {
      const base = `http://127.0.0.1:${addr.port}`;
      const askRes = await fetch(`${base}/api/ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          question: 'Why?',
          scenarioId: 'monsoon-surge',
          mode: 'demo',
          overrides: {},
        }),
      });
      expect(askRes.status).toBe(200);
      const streamRes = await fetch(`${base}/api/dispatch/stream`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ scenarioId: 'monsoon-surge', mode: 'demo', overrides: {} }),
      });
      expect(streamRes.status).toBe(200);
      expect(await streamRes.text()).toContain('event: manifest');
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('models peak and receding storm profiles deterministically', () => {
    const scenario = getScenario('monsoon-surge');
    const peak = simulateStormProgression(scenario, new Set(), 'peak');
    const receding = simulateStormProgression(scenario, new Set(), 'receding');
    expect(peak.length).toBeGreaterThan(0);
    expect(receding.length).toBeGreaterThan(0);
    expect(peak.at(-1)!.windKmh).toBeGreaterThan(receding.at(-1)!.windKmh);
  });

  it('streams live swarm with ModelClient and falls back on model error', async () => {
    const liveHandlers = createHandlers({
      config: readConfig({ GEMINI_API_KEY: 'test-key' }),
      clientFactory: () => ({
        generate: async () => Promise.resolve(reply({ text: 'Live briefing ready.' })),
      }),
    });
    const events: string[] = [];
    const ok = await liveHandlers.dispatchStream(
      { scenarioId: 'monsoon-surge', note: 'Road r1 flooded', mode: 'live', overrides: {} },
      { ip: 's-live', bodyBytes: 100 },
      (ev) => events.push(ev.type),
    );
    expect(ok.status).toBe(200);
    expect(events).toContain('agent:done');

    const failHandlers = createHandlers({
      config: readConfig({ GEMINI_API_KEY: 'test-key' }),
      clientFactory: () => ({
        generate: async () => Promise.reject(new Error('offline')),
      }),
    });
    const fallback = await failHandlers.dispatchStream(
      { scenarioId: 'high-wind-abort', note: '', mode: 'live', overrides: { multiSortie: true } },
      { ip: 's-fail', bodyBytes: 100 },
      () => undefined,
    );
    expect(fallback.status).toBe(200);
  });
});
