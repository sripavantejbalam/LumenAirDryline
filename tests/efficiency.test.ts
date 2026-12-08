// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createHandlers, dispatchCacheKey } from '@lumenair/server/handler';
import { createRateLimiter } from '@lumenair/server/security';
import { allocateKits } from '@lumenair/core/core/allocation';
import { findRoute } from '@lumenair/core/core/routing';
import { DispatchRequestSchema } from '@lumenair/core/schemas/mission';
import { getScenario } from '@lumenair/core/scenarios';
import type { MedicalKit, MissionManifest } from '@lumenair/core/types';

vi.stubEnv('GEMINI_API_KEY', '');
const ctx = (ip: string) => ({ ip, bodyBytes: 64 });

/** Deterministic pseudo-random generator so property tests are reproducible. */
function lcg(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1_664_525 + 1_013_904_223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

describe('request path efficiency', () => {
  it('collapses concurrent identical dispatches into one swarm run', async () => {
    const h = createHandlers();
    const body = { scenarioId: 'monsoon-surge', mode: 'demo' };
    const [a, b] = await Promise.all([h.dispatch(body, ctx('a')), h.dispatch(body, ctx('b'))]);
    const first = a.body as MissionManifest;
    const second = b.body as MissionManifest;
    expect(first.mode).toBe('demo');
    expect(second.mode).toBe('cached');
    expect(second.missionId).toBe(first.missionId);
  });

  it('shares a cache entry between equivalent what-if requests', async () => {
    const h = createHandlers();
    const base = { scenarioId: 'monsoon-surge', mode: 'demo' };
    await h.dispatch({ ...base, overrides: { blockedEdgeIds: ['r1', 'r2'] } }, ctx('c'));
    const again = await h.dispatch(
      { ...base, overrides: { blockedEdgeIds: ['r2', 'r1', 'r2'] } },
      ctx('d'),
    );
    expect(again.body).toMatchObject({ mode: 'cached' });
  });

  it('builds a canonical cache key independent of blocked-edge order', () => {
    const parse = (ids: string[]) =>
      DispatchRequestSchema.parse({
        scenarioId: 'monsoon-surge',
        overrides: { blockedEdgeIds: ids },
      });
    expect(dispatchCacheKey(parse(['b', 'a']))).toBe(dispatchCacheKey(parse(['a', 'b', 'a'])));
    expect(dispatchCacheKey(parse(['a']))).not.toBe(dispatchCacheKey(parse(['b'])));
  });

  it('does not let one failed run poison later identical requests', async () => {
    const h = createHandlers({
      cache: {
        get: () => undefined,
        set: () => {
          throw new Error('cache down');
        },
        size: 0,
      },
    });
    const body = { scenarioId: 'monsoon-surge', mode: 'demo' };
    expect((await h.dispatch(body, ctx('e'))).status).toBe(500);
    expect((await h.dispatch(body, ctx('f'))).status).toBe(500);
  });

  it('keeps rate-limiter memory bounded to the window', () => {
    let t = 0;
    const limiter = createRateLimiter({ maxRequests: 3, windowMs: 100, now: () => t });
    for (let i = 0; i < 1000; i += 1) {
      t += 40;
      expect(limiter.allow('ip')).toBe(true);
    }
  });
});

describe('engine correctness after optimisation', () => {
  const kit = (i: number, weightKg: number, clinicalUrgency: number): MedicalKit => ({
    sku: `k${i}`,
    name: `k${i}`,
    weightKg,
    clinicalUrgency,
    destinationId: 'x',
  });

  it('knapsack matches brute force on 200 random instances', () => {
    const rand = lcg(42);
    for (let trial = 0; trial < 200; trial += 1) {
      const n = 1 + Math.floor(rand() * 9);
      const kits = Array.from({ length: n }, (_, i) =>
        kit(i, Math.round((0.1 + rand() * 3) * 10) / 10, 1 + Math.floor(rand() * 100)),
      );
      const capacity = Math.round(rand() * 80) / 10;
      let best = 0;
      for (let mask = 0; mask < 1 << n; mask += 1) {
        let w = 0;
        let u = 0;
        kits.forEach((k, i) => {
          if (mask & (1 << i)) {
            w += k.weightKg;
            u += k.clinicalUrgency;
          }
        });
        if (w <= capacity + 1e-9) best = Math.max(best, u);
      }
      const result = allocateKits(kits, capacity);
      expect(result.totalUrgency).toBe(best);
      expect(result.totalWeightKg).toBeLessThanOrEqual(capacity + 1e-9);
      expect(result.selected.length + result.deferred.length).toBe(n);
    }
  });

  it('A* finds the same cost-optimal route on repeated calls (node index reuse)', () => {
    const s = getScenario('monsoon-surge');
    const first = findRoute(s, s.depotId, s.nodes[s.nodes.length - 1]!.id, s.truck);
    const second = findRoute(s, s.depotId, s.nodes[s.nodes.length - 1]!.id, s.truck);
    expect(second).toEqual(first);
  });
});
