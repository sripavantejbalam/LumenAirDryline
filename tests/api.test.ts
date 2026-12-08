// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createHandlers, getHandlers } from '@lumenair/server/handler';
import { createRateLimiter } from '@lumenair/server/security';
import { MissionManifestSchema } from '@lumenair/core/schemas/mission';
import { scriptedClient } from './mockModel';

vi.stubEnv('GEMINI_API_KEY', '');
const ctx = (ip = '10.0.0.1') => ({ ip, bodyBytes: 64 });
const valid = { scenarioId: 'monsoon-surge', mode: 'demo' };

describe('framework-agnostic handlers', () => {
  it('reports health and mode', () => {
    expect(createHandlers().health()).toEqual({
      status: 200,
      body: { status: 'ok', mode: 'demo', version: '1.0.0' },
    });
    const live = createHandlers({
      config: { apiKey: 'k', models: { primary: 'p', fallback: 'f', timeoutMs: 100 } },
      clientFactory: () => scriptedClient(),
    });
    expect(live.health().body.mode).toBe('live');
  });

  it('returns a Zod-valid manifest and then serves it from cache', async () => {
    const h = createHandlers();
    const first = await h.dispatch(valid, ctx());
    expect(first.status).toBe(200);
    expect(MissionManifestSchema.safeParse(first.body).success).toBe(true);
    const second = await h.dispatch(valid, ctx());
    expect(second.body).toMatchObject({ mode: 'cached' });
  });

  it('rejects invalid payloads with 400 and a request id', async () => {
    const h = createHandlers();
    for (const bad of [
      {},
      { scenarioId: 'nope' },
      { ...valid, extra: 1 },
      { ...valid, note: 'x'.repeat(501) },
      null,
    ]) {
      const res = await h.dispatch(bad, ctx());
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        error: 'Invalid dispatch request',
        requestId: expect.any(String) as string,
      });
    }
  });

  it('enforces size, origin and rate limits', async () => {
    const h = createHandlers({ limiter: createRateLimiter({ maxRequests: 1, windowMs: 60_000 }) });
    expect((await h.dispatch(valid, { ...ctx(), bodyBytes: 5000 })).status).toBe(413);
    expect(
      (await h.dispatch(valid, { ...ctx(), origin: 'https://evil.dev', host: 'app.dev' })).status,
    ).toBe(403);
    expect((await h.dispatch(valid, ctx('9.9.9.9'))).status).toBe(200);
    expect((await h.dispatch(valid, ctx('9.9.9.9'))).status).toBe(429);
  });

  it('runs live mode with an injected client and does not cache fallbacks', async () => {
    const failing = scriptedClient(() => Promise.reject(new Error('x')));
    const h = createHandlers({
      config: { apiKey: 'k', models: { primary: 'p', fallback: 'f', timeoutMs: 100 } },
      clientFactory: () => failing,
    });
    const a = await h.dispatch({ ...valid, mode: 'live' }, ctx());
    const b = await h.dispatch({ ...valid, mode: 'live' }, ctx());
    expect(a.body).toMatchObject({ mode: 'fallback' });
    expect(b.body).toMatchObject({ mode: 'fallback' });
  });

  it('returns a sanitised 500 when the swarm throws', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const h = createHandlers({
      cache: {
        get: () => undefined,
        set: () => {
          throw new Error('secret detail');
        },
        size: 0,
      },
    });
    const res = await h.dispatch(valid, ctx());
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('secret');
    errorSpy.mockRestore();
  });

  it('memoises the default handlers', () => {
    expect(getHandlers()).toBe(getHandlers());
  });
});
