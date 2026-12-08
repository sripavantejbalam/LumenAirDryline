import type { MissionManifest } from '../../shared/types';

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

function makeTrack(ids: string[], pt: (id: string) => Pt, start: number, end: number): Track {
  const points = ids.map(pt);
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Pt;
    const b = points[i] as Pt;
    cum.push((cum[i - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
  }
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
  if (manifest.deliveryMode === 'truck-only' || drone.status !== 'ok' || !drone.launchNodeId) {
    return { truck: truckTrack, drone: null, total: truck.etaMin };
  }
  const launch = truck.etaMin + launchPrepMin;
  const droneTrack = makeTrack(
    [drone.launchNodeId, ...drone.stops, drone.launchNodeId],
    pt,
    launch,
    launch + drone.flightMin,
  );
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
  const total = track.cum[track.cum.length - 1] as number;
  const dist = progress(track, t) * total;
  for (let i = 1; i < track.points.length; i++) {
    const c0 = track.cum[i - 1] as number;
    const c1 = track.cum[i] as number;
    if (dist <= c1 || i === track.points.length - 1) {
      const a = track.points[i - 1] as Pt;
      const b = track.points[i] as Pt;
      const f = c1 > c0 ? Math.min(1, (dist - c0) / (c1 - c0)) : 1;
      return { segment: i - 1, point: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f } };
    }
  }
  return { segment: 0, point: track.points[0] as Pt };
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
  const truckDest = nameOf(truck.ids[truck.ids.length - 1] as string);
  if (t < truck.end) return `Truck driving to ${truckDest}`;
  if (!drone) return `Truck arrived at ${truckDest}. Mission complete.`;
  const base = nameOf(drone.ids[0] as string);
  if (t < drone.start) return `Loading the drone at ${base}`;
  if (t >= drone.end) return `Drone back at ${base}. Mission complete.`;
  const { segment } = locate(drone, t);
  const next = drone.ids[segment + 1] as string;
  return segment + 1 === drone.ids.length - 1
    ? `Drone returning to ${base}`
    : `Drone flying to ${nameOf(next)}`;
}
