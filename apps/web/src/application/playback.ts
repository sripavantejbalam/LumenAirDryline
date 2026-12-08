import type { MissionManifest } from '@lumenair/core/types';

export interface Pt {
  x: number;
  y: number;
}

/** A vehicle's movement along a polyline of road/air waypoints between two mission times. */
export interface Track {
  ids: string[];
  points: Pt[];
  /** Cumulative polyline length at each waypoint, in chart pixels. */
  cum: number[];
  start: number;
  end: number;
}

/** When each vehicle moves, in mission minutes from dispatch. */
export interface Timeline {
  truck: Track;
  drone: Track | null;
  total: number;
}

/** Drone round trip (launch → stops → launch) when the mission flies, else empty. */
export function droneLoop(manifest: MissionManifest | null | undefined): string[] {
  const drone = manifest?.drone;
  if (drone?.status !== 'ok' || !drone.launchNodeId) return [];
  return [drone.launchNodeId, ...drone.stops, drone.launchNodeId];
}

function makeTrack(ids: string[], pt: (id: string) => Pt, start: number, end: number): Track {
  const points = ids.map(pt);
  const cum: number[] = [];
  let length = 0;
  points.forEach((p, i) => {
    const prev = points[i - 1];
    if (prev) length += Math.hypot(p.x - prev.x, p.y - prev.y);
    cum.push(length);
  });
  return { ids, points, cum, start, end };
}

/**
 * Builds the playback timeline from a manifest: the truck drives its road path, then (hybrid
 * missions) the drone is prepped at the handoff node and flies its round trip.
 */
export function buildTimeline(
  manifest: MissionManifest,
  pt: (id: string) => Pt,
  launchPrepMin: number,
): Timeline | null {
  const { truck, drone } = manifest;
  if (manifest.deliveryMode === 'hold' || !truck) return null;
  const truckTrack = makeTrack(truck.path, pt, 0, truck.etaMin);
  const sortie = manifest.deliveryMode === 'truck-only' ? [] : droneLoop(manifest);
  if (sortie.length === 0) return { truck: truckTrack, drone: null, total: truck.etaMin };
  const launch = truck.etaMin + launchPrepMin;
  const droneTrack = makeTrack(sortie, pt, launch, launch + drone.flightMin);
  return { truck: truckTrack, drone: droneTrack, total: droneTrack.end };
}

/** Fraction of the way through a track at mission time `t`, clamped to [0, 1]. */
function progress(track: Track, t: number): number {
  const span = track.end - track.start;
  if (span <= 0) return t >= track.end ? 1 : 0;
  return Math.min(1, Math.max(0, (t - track.start) / span));
}

/** Index of the segment the vehicle is on, and the point it has reached. */
function locate(track: Track, t: number): { segment: number; point: Pt } {
  const { points, cum } = track;
  const dist = progress(track, t) * (cum.at(-1) ?? 0);
  const lastIndex = points.length - 1;
  for (let i = 1; i <= lastIndex; i++) {
    const a = points[i - 1];
    const b = points[i];
    const c0 = cum[i - 1] ?? 0;
    const c1 = cum[i] ?? 0;
    if (a && b && (dist <= c1 || i === lastIndex)) {
      const f = c1 > c0 ? Math.min(1, (dist - c0) / (c1 - c0)) : 1;
      return { segment: i - 1, point: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f } };
    }
  }
  return { segment: 0, point: points[0] ?? { x: 0, y: 0 } };
}

/** Where a vehicle is at mission time `t` (parked at either end outside its window). */
export function positionAt(track: Track, t: number): Pt {
  return locate(track, t).point;
}

/** The part of a track already covered at time `t`, for drawing the trail behind a vehicle. */
export function trailAt(track: Track, t: number): Pt[] {
  if (t <= track.start) return [];
  const { segment, point } = locate(track, t);
  return [...track.points.slice(0, segment + 1), point];
}

/** Drone battery percentage at time `t`, draining linearly over the flight. */
export function batteryAt(manifest: MissionManifest, timeline: Timeline, t: number): number | null {
  if (!timeline.drone) return null;
  const used = 100 - manifest.drone.batteryRemainingPct;
  return Math.round((100 - used * progress(timeline.drone, t)) * 10) / 10;
}

/** Plain-language description of what is happening at mission time `t`. */
export function phaseAt(timeline: Timeline, t: number, nameOf: (id: string) => string): string {
  const { truck, drone } = timeline;
  const truckDest = nameOf(truck.ids.at(-1) ?? '');
  if (t < truck.end) return `Truck driving to ${truckDest}`;
  if (!drone) return `Truck arrived at ${truckDest}. Mission complete.`;
  const base = nameOf(drone.ids[0] ?? '');
  if (t < drone.start) return `Loading the drone at ${base}`;
  if (t >= drone.end) return `Drone back at ${base}. Mission complete.`;
  const { segment } = locate(drone, t);
  const next = drone.ids[segment + 1];
  return next === undefined || segment + 1 === drone.ids.length - 1
    ? `Drone returning to ${base}`
    : `Drone flying to ${nameOf(next)}`;
}
