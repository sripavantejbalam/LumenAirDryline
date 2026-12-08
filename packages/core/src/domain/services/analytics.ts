import type { Coordinate, Drone, MedicalKit, Wind } from '../types.js';
import { allocateKits } from './allocation.js';
import { planFlight } from './dronePhysics.js';

export interface WindSweepPoint {
  windKmh: number;
  status: 'ok' | 'abort';
  batteryUsedPct: number;
  batteryRemainingPct: number;
  flightMin: number;
  avgGroundSpeedKmh: number;
}

export interface PayloadParetoPoint {
  capacityKg: number;
  totalUrgency: number;
  selectedCount: number;
  totalWeightKg: number;
}

/** Sweeps wind speed from 0 to 80 km/h in 5 km/h steps to reveal the drone's abort envelope. */
export function computeWindSweep(
  launch: Coordinate,
  stops: readonly Coordinate[],
  drone: Drone,
  wind: Wind,
  payloadKg: number,
): WindSweepPoint[] {
  if (stops.length === 0) return [];
  const points: WindSweepPoint[] = [];
  for (let speed = 0; speed <= 80; speed += 5) {
    const flight = planFlight(launch, stops, drone, { ...wind, speedKmh: speed }, payloadKg);
    points.push({
      windKmh: speed,
      status: flight.status,
      batteryUsedPct: flight.batteryUsedPct,
      batteryRemainingPct: flight.batteryRemainingPct,
      flightMin: flight.flightMin,
      avgGroundSpeedKmh: flight.avgGroundSpeedKmh,
    });
  }
  return points;
}

/** Sweeps drone payload capacity from 1 kg to `maxKg` to plot the clinical-urgency Pareto curve. */
export function computePayloadPareto(
  kits: readonly MedicalKit[],
  maxKg = 10,
): PayloadParetoPoint[] {
  const ceiling = Math.max(10, Math.ceil(maxKg));
  const points: PayloadParetoPoint[] = [];
  for (let cap = 1; cap <= ceiling; cap += 1) {
    const alloc = allocateKits(kits, cap);
    points.push({
      capacityKg: cap,
      totalUrgency: alloc.totalUrgency,
      selectedCount: alloc.selected.length,
      totalWeightKg: alloc.totalWeightKg,
    });
  }
  return points;
}
