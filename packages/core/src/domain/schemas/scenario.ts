import { z } from 'zod';

/** WGS-84 coordinate in decimal degrees. */
export const CoordinateSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});

const NodeKindSchema = z.enum(['depot', 'village', 'clinic', 'junction', 'perimeter']);

/** A node of the regional road graph (depot, clinic, village, junction or dry perimeter). */
export const RoadNodeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: NodeKindSchema,
  position: CoordinateSchema,
  dry: z.boolean(),
});

/** An undirected road segment with its current flood state. */
export const RoadEdgeSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  km: z.number().positive(),
  floodDepthM: z.number().min(0),
  impassable: z.boolean(),
});

/** Polygon outlining an inundated area, rendered on the operations map. */
const FloodZoneSchema = z.object({
  id: z.string().min(1),
  depthM: z.number().min(0),
  polygon: z.array(CoordinateSchema).min(3),
});

/** Surface/aloft wind: speed and the compass direction it blows FROM. */
export const WindSchema = z.object({
  speedKmh: z.number().min(0).max(250),
  fromDeg: z.number().min(0).lt(360),
});

export const TruckSchema = z.object({
  id: z.string().min(1),
  speedKmh: z.number().positive(),
  maxWadingDepthM: z.number().min(0),
  maxPayloadKg: z.number().positive(),
});

export const DroneSchema = z.object({
  id: z.string().min(1),
  cruiseKmh: z.number().positive(),
  maxPayloadKg: z.number().positive(),
  batteryWh: z.number().positive(),
  whPerKm: z.number().positive(),
  maxWindKmh: z.number().positive(),
  reservePct: z.number().min(0).max(100),
});

/** A medical stock-keeping unit requested by a destination clinic. */
export const MedicalKitSchema = z.object({
  sku: z.string().min(1),
  name: z.string().min(1),
  weightKg: z.number().positive(),
  clinicalUrgency: z.number().int().min(1).max(100),
  destinationId: z.string().min(1),
});

export const ScenarioIdSchema = z.enum(['monsoon-surge', 'high-wind-abort', 'dual-clinic-triage']);

/** A complete crisis scenario: graph, hazards, fleet and demand. */
export const ScenarioSchema = z.object({
  id: ScenarioIdSchema,
  title: z.string().min(1),
  summary: z.string().min(1),
  depotId: z.string().min(1),
  nodes: z.array(RoadNodeSchema).min(2),
  edges: z.array(RoadEdgeSchema).min(1),
  floodZones: z.array(FloodZoneSchema),
  wind: WindSchema,
  truck: TruckSchema,
  drone: DroneSchema,
  kits: z.array(MedicalKitSchema).min(1),
});
