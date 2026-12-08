import type { Drone, RoadEdge, RoadNode, Truck, Wind } from '@lumenair/core/types';

export const truck: Truck = { id: 'T', speedKmh: 40, maxWadingDepthM: 0.5, maxPayloadKg: 800 };

export const drone: Drone = {
  id: 'D',
  cruiseKmh: 72,
  maxPayloadKg: 5,
  batteryWh: 900,
  whPerKm: 12,
  maxWindKmh: 45,
  reservePct: 20,
};

export const calm: Wind = { speedKmh: 0, fromDeg: 0 };

export const node = (
  id: string,
  lat: number,
  lon: number,
  kind: RoadNode['kind'] = 'junction',
  dry = true,
): RoadNode => ({ id, name: id.toUpperCase(), kind, position: { lat, lon }, dry });

export const edge = (
  id: string,
  from: string,
  to: string,
  km: number,
  floodDepthM = 0,
  impassable = false,
): RoadEdge => ({ id, from, to, km, floodDepthM, impassable });

/** Diamond graph: A→B→D is short but B–D floods; A→C→D is longer and dry. */
export const diamond = {
  nodes: [
    node('a', 26.0, 91.0, 'depot'),
    node('b', 26.05, 91.05),
    node('c', 25.95, 91.05),
    node('d', 26.0, 91.1, 'clinic', false),
  ],
  edges: [
    edge('ab', 'a', 'b', 8),
    edge('bd', 'b', 'd', 8, 0.3),
    edge('ac', 'a', 'c', 9),
    edge('cd', 'c', 'd', 9),
  ],
};
