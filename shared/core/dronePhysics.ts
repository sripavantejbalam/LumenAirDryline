import type { Coordinate, Drone, Wind } from '../types.js';
import { bearingDeg, haversineKm, round } from './geo.js';

/** Additional energy draw per kilogram of payload (fraction of baseline). */
const PAYLOAD_ENERGY_FACTOR = 0.08;

type AbortReason = 'WIND_LIMIT' | 'HEADWIND_STALL' | 'PAYLOAD_LIMIT' | 'RESERVE_FLOOR';

interface LegPerformance {
  km: number;
  groundSpeedKmh: number;
  minutes: number;
}

export interface FlightPlan {
  status: 'ok' | 'abort';
  reason: AbortReason | null;
  km: number;
  flightMin: number;
  deliveryMin: number;
  batteryUsedPct: number;
  batteryRemainingPct: number;
  avgGroundSpeedKmh: number;
}

/**
 * Groundspeed along a track using the wind triangle: the drone crabs into the crosswind
 * component and gains/loses the along-track component. Returns 0 when it cannot make headway.
 */
export function groundSpeedKmh(airspeedKmh: number, trackDeg: number, wind: Wind): number {
  const windTowardRad = (((wind.fromDeg + 180) % 360) - trackDeg) * (Math.PI / 180);
  const along = wind.speedKmh * Math.cos(windTowardRad);
  const cross = wind.speedKmh * Math.sin(windTowardRad);
  if (Math.abs(cross) >= airspeedKmh) return 0;
  return Math.max(0, Math.sqrt(airspeedKmh ** 2 - cross ** 2) + along);
}

/** Distance, groundspeed and time for one straight leg. */
export function legPerformance(
  from: Coordinate,
  to: Coordinate,
  drone: Drone,
  wind: Wind,
): LegPerformance {
  const km = haversineKm(from, to);
  const gs = groundSpeedKmh(drone.cruiseKmh, bearingDeg(from, to), wind);
  return { km, groundSpeedKmh: gs, minutes: gs > 0 ? (km / gs) * 60 : Infinity };
}

function aborted(reason: AbortReason, partial: Partial<FlightPlan> = {}): FlightPlan {
  return {
    status: 'abort',
    reason,
    km: 0,
    flightMin: 0,
    deliveryMin: 0,
    batteryUsedPct: 0,
    batteryRemainingPct: 100,
    avgGroundSpeedKmh: 0,
    ...partial,
  };
}

/**
 * Plans a closed drone sortie launch → stops… → launch. Energy is proportional to time aloft at
 * cruise power, scaled by payload. Hard safety gates: wind above `maxWindKmh`, payload above
 * `maxPayloadKg`, any leg without headway, or landing below the `reservePct` battery floor.
 */
export function planFlight(
  launch: Coordinate,
  stops: readonly Coordinate[],
  drone: Drone,
  wind: Wind,
  payloadKg: number,
): FlightPlan {
  if (wind.speedKmh > drone.maxWindKmh) return aborted('WIND_LIMIT');
  if (payloadKg > drone.maxPayloadKg) return aborted('PAYLOAD_LIMIT');

  const waypoints = [launch, ...stops, launch];
  let km = 0;
  let minutes = 0;
  let deliveryMin = 0;
  for (let i = 1; i < waypoints.length; i += 1) {
    const leg = legPerformance(
      waypoints[i - 1] as Coordinate,
      waypoints[i] as Coordinate,
      drone,
      wind,
    );
    if (leg.groundSpeedKmh === 0) return aborted('HEADWIND_STALL');
    km += leg.km;
    minutes += leg.minutes;
    if (i === waypoints.length - 2) deliveryMin = minutes;
  }

  const cruisePowerW = drone.whPerKm * drone.cruiseKmh;
  const energyWh = cruisePowerW * (minutes / 60) * (1 + PAYLOAD_ENERGY_FACTOR * payloadKg);
  const usedPct = (energyWh / drone.batteryWh) * 100;
  const plan: FlightPlan = {
    status: 'ok',
    reason: null,
    km: round(km),
    flightMin: round(minutes),
    deliveryMin: round(deliveryMin),
    batteryUsedPct: round(usedPct),
    batteryRemainingPct: round(100 - usedPct),
    avgGroundSpeedKmh: round(minutes > 0 ? km / (minutes / 60) : 0),
  };
  return 100 - usedPct < drone.reservePct
    ? { ...plan, status: 'abort', reason: 'RESERVE_FLOOR' }
    : plan;
}
