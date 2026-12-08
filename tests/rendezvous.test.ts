// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  LAUNCH_PREP_MIN,
  orderStops,
  selectRendezvous,
  type RendezvousInput,
} from '@lumenair/core/core/rendezvous';
import { getScenario, resolveScenario, SCENARIOS } from '@lumenair/core/scenarios';
import { calm, drone, edge, node, truck } from './fixtures';

function inputFor(
  id: Parameters<typeof getScenario>[0],
  stopIds: string[],
  blocked: string[] = [],
): RendezvousInput {
  const { scenario, blocked: set } = resolveScenario(id, { blockedEdgeIds: blocked });
  return {
    graph: scenario,
    depotId: scenario.depotId,
    truck: scenario.truck,
    drone: scenario.drone,
    wind: scenario.wind,
    blocked: set,
    stopIds,
    payloadKg: 3.5,
  };
}

describe('dry-perimeter rendezvous', () => {
  it('hands off at the fastest dry perimeter when the clinic is cut off (monsoon-surge)', () => {
    const plan = selectRendezvous(inputFor('monsoon-surge', ['cl-majuli']));
    expect(plan.deliveryMode).toBe('hybrid');
    expect(plan.rendezvousNodeId).toBe('pr-south');
    expect(plan.totalEtaMin).toBeCloseTo(
      (plan.truck?.etaMin ?? 0) + LAUNCH_PREP_MIN + (plan.flight?.deliveryMin ?? 0),
      1,
    );
    expect(plan.candidatesEvaluated).toBe(2);
  });

  it('switches to the other perimeter when the operator blocks a road', () => {
    const plan = selectRendezvous(inputFor('monsoon-surge', ['cl-majuli'], ['r4']));
    expect(plan.rendezvousNodeId).toBe('pr-east');
  });

  it('falls back to truck-only when wind grounds the drone (high-wind-abort)', () => {
    const plan = selectRendezvous(inputFor('high-wind-abort', ['cl-majuli']));
    expect(plan.deliveryMode).toBe('truck-only');
    expect(plan.flight?.reason).toBe('WIND_LIMIT');
    expect(plan.truck?.path.at(-1)).toBe('cl-majuli');
  });

  it('holds when neither road nor air is safe', () => {
    const plan = selectRendezvous(inputFor('high-wind-abort', ['cl-majuli'], ['r7']));
    expect(plan.deliveryMode).toBe('hold');
    expect(plan.totalEtaMin).toBeNull();
    expect(selectRendezvous(inputFor('monsoon-surge', [])).deliveryMode).toBe('hold');
  });

  it('prefers truck-direct when it is faster than a drone handoff', () => {
    const graph = {
      nodes: [
        node('dep', 26, 91, 'depot'),
        node('per', 26.05, 91, 'perimeter'),
        node('cl', 26.01, 91, 'clinic'),
      ],
      edges: [edge('e1', 'dep', 'per', 40), edge('e2', 'dep', 'cl', 1.2)],
    };
    const plan = selectRendezvous({
      graph,
      depotId: 'dep',
      truck,
      drone,
      wind: calm,
      blocked: new Set(),
      stopIds: ['cl'],
      payloadKg: 1,
    });
    expect(plan.deliveryMode).toBe('truck-only');
    expect(plan.totalEtaMin).toBe(plan.truck?.etaMin);
  });

  it('orders multiple stops by nearest neighbour', () => {
    const far = node('far', 27, 91);
    const near = node('near', 26.1, 91);
    expect(orderStops({ lat: 26, lon: 91 }, [far, near]).map((n) => n.id)).toEqual(['near', 'far']);
  });

  it('every preset scenario resolves and visits both clinics in dual triage', () => {
    expect(SCENARIOS).toHaveLength(3);
    const plan = selectRendezvous({
      ...inputFor('dual-clinic-triage', ['cl-majuli', 'cl-baro']),
      payloadKg: 4.6,
    });
    expect(plan.deliveryMode).toBe('hybrid');
    expect(new Set(plan.stopOrder)).toEqual(new Set(['cl-majuli', 'cl-baro']));
  });

  it('applies wind overrides and ignores unknown edges', () => {
    const { scenario, blocked } = resolveScenario('monsoon-surge', {
      blockedEdgeIds: ['nope', 'r1'],
      windKmh: 60,
    });
    expect(scenario.wind.speedKmh).toBe(60);
    expect([...blocked]).toEqual(['r1']);
    expect(() => getScenario('bogus' as never)).toThrow();
  });
});
