// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  brokerSummary,
  coordinatorSummary,
  fleetSummary,
  weatherSummary,
} from '@lumenair/server/agents/narrative';
import type { CoordinationResult } from '@lumenair/server/agents/tools';
import { selectRendezvous, type RendezvousPlan } from '@lumenair/core/core/rendezvous';
import { getScenario } from '@lumenair/core/scenarios';
import type { Allocation } from '@lumenair/core/types';
import { phaseAt, positionAt, trailAt, type Track } from '@lumenair/web/lib/playback';
import { calm, drone, edge, node, truck } from './fixtures';

const scenario = getScenario('monsoon-surge');
const allocation: Allocation = {
  capacityKg: 5,
  selected: [],
  deferred: [],
  totalUrgency: 0,
  totalWeightKg: 0,
};
const plan = (overrides: Partial<RendezvousPlan>): CoordinationResult => ({
  plan: {
    deliveryMode: 'hold',
    rendezvousNodeId: null,
    truck: null,
    flight: null,
    stopOrder: [],
    totalEtaMin: null,
    candidatesEvaluated: 0,
    ...overrides,
  },
  allocation,
});

describe('agent narratives', () => {
  it('summarises weather inside and above the drone ceiling', () => {
    const base = {
      windKmh: 20,
      windFromDeg: 90,
      droneMaxWindKmh: 45,
      closedEdgeIds: ['r1'],
      maxFloodDepthM: 1.2,
    };
    expect(weatherSummary({ ...base, droneWindOk: true }).status).toBe('ok');
    const high = weatherSummary({ ...base, windKmh: 60, droneWindOk: false });
    expect(high.status).toBe('warning');
    expect(high.summary).toContain('EXCEEDS');
  });

  it('names the fastest reachable perimeter, or warns when none is reachable', () => {
    const fleet = { truckId: 'T1', maxWadingDepthM: 0.5 };
    expect(fleetSummary({ ...fleet, perimeters: [] }, scenario).status).toBe('warning');
    const perimeters = [
      { nodeId: 'pr-north', km: 9, etaMin: 30, floodRisk: 0 },
      { nodeId: 'pr-south', km: 5, etaMin: 12, floodRisk: 0 },
      { nodeId: 'unknown', km: 7, etaMin: 20, floodRisk: 0 },
    ];
    const ok = fleetSummary({ ...fleet, perimeters }, scenario);
    expect(ok.status).toBe('ok');
    expect(ok.summary).toContain('in 12 min');
  });

  it('flags deferred kits', () => {
    expect(brokerSummary(allocation, 0).status).toBe('ok');
    const deferred = { ...allocation, deferred: [scenario.kits[0]!] };
    expect(brokerSummary(deferred, 1).status).toBe('warning');
  });

  it('describes hybrid, truck-only and hold decisions, with and without a flight', () => {
    expect(coordinatorSummary(plan({ deliveryMode: 'hybrid' }), scenario).status).toBe('ok');
    expect(coordinatorSummary(plan({ deliveryMode: 'truck-only' }), scenario).summary).toContain(
      'not used',
    );
    const aborted = selectRendezvous({
      graph: scenario,
      depotId: scenario.depotId,
      truck: scenario.truck,
      drone: scenario.drone,
      wind: { speedKmh: 90, fromDeg: 0 },
      blocked: new Set(),
      stopIds: ['cl-majuli'],
      payloadKg: 1,
    }).flight;
    const truckOnly = coordinatorSummary(
      plan({ deliveryMode: 'truck-only', flight: aborted }),
      scenario,
    );
    expect(truckOnly.summary).toContain('WIND_LIMIT');
    expect(coordinatorSummary(plan({}), scenario).summary).toContain('no reachable handoff');
    expect(coordinatorSummary(plan({ flight: aborted }), scenario).summary).toContain('WIND_LIMIT');
  });
});

describe('rendezvous edge cases', () => {
  const graph = {
    nodes: [
      node('a', 26.0, 91.0, 'depot'),
      node('p', 26.0, 91.01, 'perimeter'),
      node('c', 26.0, 91.02, 'clinic'),
    ],
    edges: [edge('ap', 'a', 'p', 1.2), edge('pc', 'p', 'c', 1.2)],
  };
  const input = {
    graph,
    depotId: 'a',
    truck,
    drone,
    wind: calm,
    blocked: new Set<string>(),
    stopIds: ['c'],
    payloadKg: 1,
  };

  it('prefers a short dry road over a drone handoff', () => {
    expect(selectRendezvous(input).deliveryMode).toBe('truck-only');
  });

  it('holds when there are no valid stops', () => {
    const held = selectRendezvous({ ...input, stopIds: ['missing'] });
    expect(held.deliveryMode).toBe('hold');
    expect(held.candidatesEvaluated).toBe(0);
  });

  it('holds with the abort reason when roads are cut and the drone cannot fly', () => {
    const held = selectRendezvous({
      ...input,
      blocked: new Set(['pc']),
      wind: { speedKmh: 99, fromDeg: 0 },
    });
    expect(held.deliveryMode).toBe('hold');
    expect(held.flight?.reason).toBe('WIND_LIMIT');
  });
});

describe('playback geometry edge cases', () => {
  const track = (overrides: Partial<Track>): Track => ({
    ids: ['a', 'b'],
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
    cum: [0, 10],
    start: 0,
    end: 10,
    ...overrides,
  });

  it('parks a zero-length window at either end', () => {
    const instant = track({ start: 5, end: 5 });
    expect(positionAt(instant, 4)).toEqual({ x: 0, y: 0 });
    expect(positionAt(instant, 5)).toEqual({ x: 10, y: 0 });
  });

  it('handles stationary and empty tracks without NaN', () => {
    const still = track({
      points: [
        { x: 3, y: 3 },
        { x: 3, y: 3 },
      ],
      cum: [0, 0],
    });
    expect(positionAt(still, 5)).toEqual({ x: 3, y: 3 });
    expect(positionAt(track({ ids: [], points: [], cum: [] }), 5)).toEqual({ x: 0, y: 0 });
    expect(trailAt(track({}), 0)).toEqual([]);
  });

  it('narrates every mission phase', () => {
    const truckTrack = track({ ids: ['depot', 'perim'] });
    const droneTrack = track({
      ids: ['perim', 'clinic', 'perim'],
      start: 14,
      end: 24,
      points: [
        { x: 10, y: 0 },
        { x: 20, y: 0 },
        { x: 10, y: 0 },
      ],
      cum: [0, 10, 20],
    });
    const timeline = { truck: truckTrack, drone: droneTrack, total: 24 };
    const name = (id: string) => id.toUpperCase();
    expect(phaseAt(timeline, 5, name)).toBe('Truck driving to PERIM');
    expect(phaseAt(timeline, 12, name)).toBe('Loading the drone at PERIM');
    expect(phaseAt(timeline, 16, name)).toBe('Drone flying to CLINIC');
    expect(phaseAt(timeline, 22, name)).toBe('Drone returning to PERIM');
    expect(phaseAt(timeline, 24, name)).toBe('Drone back at PERIM. Mission complete.');
    expect(phaseAt({ ...timeline, drone: null }, 12, name)).toBe(
      'Truck arrived at PERIM. Mission complete.',
    );
  });
});
