// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { groundSpeedKmh, legPerformance, planFlight } from '@lumenair/core/core/dronePhysics';
import { calm, drone } from './fixtures';

const launch = { lat: 26.0, lon: 91.0 };
const north = { lat: 26.09, lon: 91.0 };

describe('wind-vector groundspeed', () => {
  it('equals airspeed in calm air', () => {
    expect(groundSpeedKmh(72, 45, calm)).toBeCloseTo(72, 6);
  });
  it('adds a tailwind and subtracts a headwind', () => {
    expect(groundSpeedKmh(72, 0, { speedKmh: 20, fromDeg: 180 })).toBeCloseTo(92, 6);
    expect(groundSpeedKmh(72, 0, { speedKmh: 20, fromDeg: 0 })).toBeCloseTo(52, 6);
  });
  it('crabs into a crosswind', () => {
    expect(groundSpeedKmh(50, 0, { speedKmh: 30, fromDeg: 90 })).toBeCloseTo(40, 6);
  });
  it('returns 0 when the drone cannot make headway', () => {
    expect(groundSpeedKmh(30, 0, { speedKmh: 40, fromDeg: 90 })).toBe(0);
    expect(groundSpeedKmh(30, 0, { speedKmh: 40, fromDeg: 0 })).toBe(0);
  });
  it('computes leg timing', () => {
    const leg = legPerformance(launch, north, drone, calm);
    expect(leg.km).toBeCloseTo(10, 0);
    expect(leg.minutes).toBeCloseTo((leg.km / 72) * 60, 6);
    expect(
      legPerformance(launch, north, { ...drone, cruiseKmh: 10 }, { speedKmh: 20, fromDeg: 0 })
        .minutes,
    ).toBe(Infinity);
  });
});

describe('drone sortie safety gates', () => {
  it('plans a safe round trip with battery above the reserve floor', () => {
    const plan = planFlight(launch, [north], drone, calm, 3);
    expect(plan.status).toBe('ok');
    expect(plan.km).toBeCloseTo(20, 0);
    expect(plan.deliveryMin).toBeCloseTo(plan.flightMin / 2, 0);
    expect(plan.batteryRemainingPct).toBeGreaterThanOrEqual(20);
    expect(plan.batteryUsedPct + plan.batteryRemainingPct).toBeCloseTo(100, 6);
  });
  it('aborts at 55 km/h wind against a 45 km/h ceiling', () => {
    const plan = planFlight(launch, [north], drone, { speedKmh: 55, fromDeg: 240 }, 1);
    expect(plan).toMatchObject({ status: 'abort', reason: 'WIND_LIMIT', batteryRemainingPct: 100 });
  });
  it('aborts when payload exceeds the limit', () => {
    expect(planFlight(launch, [north], drone, calm, 6).reason).toBe('PAYLOAD_LIMIT');
  });
  it('aborts when a leg has no headway', () => {
    const weak = { ...drone, cruiseKmh: 20, maxWindKmh: 100 };
    expect(planFlight(launch, [north], weak, { speedKmh: 30, fromDeg: 0 }, 1).reason).toBe(
      'HEADWIND_STALL',
    );
  });
  it('enforces the hard 20% battery reserve floor', () => {
    const small = { ...drone, batteryWh: 250 };
    const plan = planFlight(launch, [north], small, calm, 5);
    expect(plan.status).toBe('abort');
    expect(plan.reason).toBe('RESERVE_FLOOR');
    expect(plan.batteryRemainingPct).toBeLessThan(20);
  });
  it('handles a sortie with no stops', () => {
    expect(planFlight(launch, [], drone, calm, 0)).toMatchObject({
      status: 'ok',
      km: 0,
      deliveryMin: 0,
    });
  });
});
