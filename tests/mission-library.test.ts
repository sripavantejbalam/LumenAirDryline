// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createHandlers } from '@lumenair/server/handler';
import { getScenario } from '@lumenair/core/scenarios';
import type { MissionManifest, ScenarioId } from '@lumenair/core/types';
import { chartGeometry } from '@lumenair/web/lib/chartGeometry';
import { mapDetail } from '@lumenair/web/lib/mapDetails';
import { diffPlans } from '@lumenair/web/lib/planDiff';
import {
  batteryAt,
  buildTimeline,
  phaseAt,
  positionAt,
  trailAt,
  type Timeline,
} from '@lumenair/web/lib/playback';

async function manifestFor(
  scenarioId: ScenarioId,
  overrides: Record<string, unknown> = {},
  ip = 'lib',
): Promise<MissionManifest> {
  const res = await createHandlers().dispatch(
    { scenarioId, overrides: { blockedEdgeIds: [], ...overrides } },
    { ip, bodyBytes: 10 },
  );
  return res.body as MissionManifest;
}

const nameOf = (id: string) =>
  getScenario('monsoon-surge').nodes.find((n) => n.id === id)?.name ?? id;

describe('playback timeline', () => {
  it('sequences truck, drone prep and the drone round trip for hybrid missions', async () => {
    const m = await manifestFor('monsoon-surge');
    const { pt } = chartGeometry(getScenario('monsoon-surge'));
    const tl = buildTimeline(m, pt, 4) as Timeline;
    expect(m.deliveryMode).toBe('hybrid');
    expect(tl.truck.end).toBe(m.truck?.etaMin);
    expect(tl.drone?.start).toBeCloseTo((m.truck?.etaMin ?? 0) + 4);
    expect(tl.total).toBeCloseTo(tl.drone?.end ?? 0);

    expect(positionAt(tl.truck, -1)).toEqual(tl.truck.points[0]);
    expect(positionAt(tl.truck, tl.total)).toEqual(tl.truck.points.at(-1));
    expect(trailAt(tl.truck, 0)).toEqual([]);
    expect(trailAt(tl.truck, tl.truck.end / 2).length).toBeGreaterThan(1);

    expect(phaseAt(tl, 0, nameOf)).toMatch(/^Truck driving to /);
    expect(phaseAt(tl, tl.truck.end + 1, nameOf)).toMatch(/^Loading the drone at /);
    const drone = tl.drone!;
    expect(phaseAt(tl, drone.start + 0.01, nameOf)).toMatch(/^Drone flying to /);
    expect(phaseAt(tl, drone.end - 0.01, nameOf)).toMatch(/^Drone returning to /);
    expect(phaseAt(tl, drone.end, nameOf)).toMatch(/Mission complete/);

    expect(batteryAt(m, tl, 0)).toBe(100);
    expect(batteryAt(m, tl, tl.total)).toBeCloseTo(m.drone.batteryRemainingPct, 0);
  });

  it('plays truck-only missions without a drone and refuses held missions', async () => {
    const m = await manifestFor('high-wind-abort');
    const { pt } = chartGeometry(getScenario('high-wind-abort'));
    const tl = buildTimeline(m, pt, 4) as Timeline;
    expect(tl.drone).toBeNull();
    expect(batteryAt(m, tl, 1)).toBeNull();
    expect(phaseAt(tl, tl.total, nameOf)).toMatch(/^Truck arrived at .*Mission complete\.$/);
    expect(buildTimeline({ ...m, deliveryMode: 'hold', truck: null }, pt, 4)).toBeNull();

    // A zero-length track parks at its end.
    const flat = { ...tl.truck, start: 5, end: 5 };
    expect(positionAt(flat, 4)).toEqual(flat.points[0]);
    expect(positionAt(flat, 5)).toEqual(flat.points.at(-1));
  });
});

describe('plan comparison', () => {
  it('describes what a re-plan changed', async () => {
    const before = await manifestFor('monsoon-surge', {}, 'd1');
    const after = await manifestFor('monsoon-surge', { blockedEdgeIds: ['r4'] }, 'd2');
    const diff = diffPlans(after, before, nameOf);
    expect(diff.routeChanged).toBe(true);
    expect(diff.summary).toMatch(/^Compared with the previous plan: /);
    expect(diff.summary).toMatch(/handoff moved from South Berm to East Berm/);
    expect(diffPlans(before, before, nameOf).summary).toBe('Same plan as before.');

    const held = { ...after, totalEtaMin: null, deliveryMode: 'hold' as const, truck: null };
    const toHold = diffPlans(held, before, nameOf);
    expect(toHold.etaDelta).toBeNull();
    expect(toHold.summary).toMatch(/no delivery is possible now/);
    expect(toHold.summary).toMatch(/delivery changed from hybrid to hold/);

    const lighter = {
      ...before,
      allocation: { ...before.allocation, totalWeightKg: before.allocation.totalWeightKg - 1 },
    };
    expect(diffPlans(lighter, before, nameOf).summary).toMatch(/1 kg less payload/);
    expect(diffPlans(before, lighter, nameOf).summary).toMatch(/1 kg more payload/);
  });
});

describe('map details', () => {
  it('explains nodes, roads and floodwater', async () => {
    const scenario = getScenario('monsoon-surge');
    const m = await manifestFor('monsoon-surge');
    const none = new Set<string>();

    const zone = scenario.floodZones[0]!;
    expect(mapDetail({ kind: 'zone', id: zone.id }, scenario, m, none)?.lines[0]).toBe(
      `${zone.depthM} m deep`,
    );
    const shallow = { ...scenario, floodZones: [{ ...zone, depthM: 0.1 }] };
    expect(mapDetail({ kind: 'zone', id: zone.id }, shallow, m, none)?.lines[1]).toMatch(
      /^Trucks can wade/,
    );

    const routeEdge = scenario.edges.find(
      (e) => m.truck?.path.includes(e.from) && m.truck.path.includes(e.to),
    )!;
    const open = mapDetail({ kind: 'edge', id: routeEdge.id }, scenario, m, none)!;
    expect(open.lines).toContain('On the current truck route');
    expect(open.action).toBe('Click to close');
    const closed = mapDetail(
      { kind: 'edge', id: routeEdge.id },
      scenario,
      m,
      new Set([routeEdge.id]),
    );
    expect(closed?.lines).toContain('Closed by you');
    expect(closed?.action).toBe('Click to reopen');

    const washed = scenario.edges.find((e) => e.impassable)!;
    expect(mapDetail({ kind: 'edge', id: washed.id }, scenario, null, none)?.lines).toContain(
      'Washed out, closed to trucks',
    );
    const deep = { ...washed, id: 'deep', impassable: false, floodDepthM: 3 };
    const withDeep = { ...scenario, edges: [...scenario.edges, deep] };
    expect(mapDetail({ kind: 'edge', id: 'deep' }, withDeep, null, none)?.lines[1]).toMatch(
      /deeper than/,
    );

    const handoff = mapDetail({ kind: 'node', id: m.rendezvousNodeId! }, scenario, m, none);
    expect(handoff?.lines).toContain('Truck hands off to the drone here');
    const clinic = mapDetail({ kind: 'node', id: 'cl-majuli' }, scenario, m, none);
    expect(clinic?.lines.join(' ')).toMatch(/kit\(s\) on this mission/);

    for (const kind of ['node', 'edge', 'zone'] as const) {
      expect(mapDetail({ kind, id: 'nope' }, scenario, m, none)).toBeNull();
    }
  });
});
