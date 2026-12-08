import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { createHandlers } from '../server/handler';
import { getScenario } from '../shared/scenarios';
import type { MissionManifest, ScenarioId } from '../shared/types';
import { App } from '../src/App';
import { chartGeometry } from '../src/lib/chartGeometry';
import { mapDetail } from '../src/lib/mapDetails';
import { diffPlans } from '../src/lib/planDiff';
import {
  batteryAt,
  buildTimeline,
  phaseAt,
  positionAt,
  trailAt,
  type Timeline,
} from '../src/lib/playback';

type Body = Record<string, unknown>;
let requests: Body[] = [];

function installFetch() {
  const handlers = createHandlers();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/health') return Response.json(handlers.health().body);
      const body = JSON.parse(init?.body as string) as Body;
      requests.push(body);
      const result = await handlers.dispatch(body, {
        ip: `feat-${requests.length}`,
        bodyBytes: 100,
      });
      return Response.json(result.body, { status: result.status });
    }),
  );
}

async function manifestFor(
  scenarioId: ScenarioId,
  overrides: Body = {},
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

beforeEach(() => {
  requests = [];
  localStorage.clear();
  installFetch();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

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
    expect(diff.summary).toMatch(/handoff moved from South Levee to East Embankment/);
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

describe('command center features', () => {
  it('shows what a what-if re-plan changed, with a ghost of the previous route', async () => {
    const { container } = render(<App />);
    await screen.findByText(/Mission MSN-.* ready/);
    fireEvent.click(screen.getByRole('button', { name: /West Junction – South Levee/ }));
    expect(
      await screen.findByText(/Compared with the previous plan: .*handoff moved/),
    ).toBeInTheDocument();
    expect(screen.getByText('Previous plan')).toBeInTheDocument();
    expect(screen.getByText('was South Levee')).toBeInTheDocument();
    expect(container.querySelector('.ghost-route')).not.toBeNull();
    expect((await axe(container)).violations).toEqual([]);

    // Switching scenario clears the comparison.
    fireEvent.click(screen.getByRole('radio', { name: /Dual-Clinic Triage/ }));
    await waitFor(() => expect(screen.queryByText(/Compared with the previous plan/)).toBeNull());
  });

  it('closes a road when it is clicked on the chart and explains features on hover', async () => {
    const { container } = render(<App />);
    await screen.findByText(/Mission MSN-.* ready/);
    const hit = container.querySelector('[data-edge="r4"]')!;
    fireEvent.mouseEnter(hit);
    expect(container.querySelector('.map-tip')).toHaveTextContent('Click to close');
    fireEvent.click(hit);
    await waitFor(() =>
      expect(requests.at(-1)).toMatchObject({ overrides: { blockedEdgeIds: ['r4'] } }),
    );
    expect(screen.getByText(/All \d+ roads, 1 closed by you/)).toBeInTheDocument();

    const canvas = container.querySelector('.chart-canvas')!;
    fireEvent.mouseLeave(canvas);
    expect(container.querySelector('.map-tip')).toBeNull();

    const zone = container.querySelector('.sounding')!.parentElement!;
    fireEvent.mouseEnter(zone);
    expect(container.querySelector('.map-tip')).toHaveTextContent('Floodwater');
    fireEvent.mouseLeave(zone);
    const nodeGroup = screen.getAllByText('Majuli Health Post', { selector: 'text' })[0]!
      .parentElement!;
    fireEvent.mouseEnter(nodeGroup);
    expect(container.querySelector('.map-tip')).toHaveTextContent('Clinic');
    fireEvent.mouseLeave(nodeGroup);
    expect(container.querySelector('.map-tip')).toBeNull();
  });

  it('plays the mission back, scrubs, pauses and returns to the full plan', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { container } = render(<App />);
    await screen.findByText(/Mission MSN-.* ready/);
    const region = screen.getByRole('region', { name: /Regional operations map/ });
    expect(within(region).getByText('Press play to watch the mission unfold.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Play mission' }));
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getAllByText(/^Truck driving to South Levee$/).length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.vehicle').length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));

    const slider = screen.getByRole('slider', { name: 'Mission time' });
    const max = Number(slider.getAttribute('max'));
    fireEvent.change(slider, { target: { value: String(max - 1) } });
    expect(screen.getAllByText(/^Drone returning to South Levee$/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Drone battery/)).toBeInTheDocument();
    expect(container.querySelectorAll('.vehicle').length).toBe(2);
    expect((await axe(container)).violations).toEqual([]);

    // Playing to the end stops; playing again restarts from zero.
    fireEvent.click(screen.getByRole('button', { name: 'Play mission' }));
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getAllByText(/Mission complete/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Play mission' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Play mission' }));
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.getAllByText(/^Truck driving to/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Show full plan' }));
    expect(container.querySelectorAll('.vehicle').length).toBe(0);
  });

  it('prints a handover and explains when a held mission cannot be played back', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    render(<App />);
    await screen.findByText(/Mission MSN-.* ready/);
    fireEvent.click(screen.getByRole('button', { name: 'Print handover' }));
    expect(print).toHaveBeenCalledOnce();

    // Close every road out of the depot: nothing can move, so the mission holds.
    for (const name of [
      /North Relief Depot – Ridge Junction/,
      /North Relief Depot – West Junction/,
    ]) {
      fireEvent.click(screen.getByRole('button', { name }));
      await waitFor(() => expect(requests.length).toBeGreaterThan(1));
    }
    expect(await screen.findByText(/Nothing to play back/)).toBeInTheDocument();
  });
});
