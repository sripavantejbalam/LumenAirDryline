import type { z } from 'zod';
import type {
  AgentNameSchema,
  AgentTraceStepSchema,
  AllocationSchema,
  AskRequestSchema,
  AskResponseSchema,
  DispatchRequestSchema,
  DroneLegSchema,
  HealthResponseSchema,
  MissionManifestSchema,
  OverridesSchema,
  RelayPlanSchema,
  SortieLegSchema,
} from './schemas/mission.js';
import type {
  CoordinateSchema,
  DroneSchema,
  MedicalKitSchema,
  RoadEdgeSchema,
  RoadNodeSchema,
  ScenarioIdSchema,
  ScenarioSchema,
  TruckSchema,
  WindSchema,
} from './schemas/scenario.js';

export type Coordinate = z.infer<typeof CoordinateSchema>;
export type RoadNode = z.infer<typeof RoadNodeSchema>;
export type RoadEdge = z.infer<typeof RoadEdgeSchema>;
export type Wind = z.infer<typeof WindSchema>;
export type Truck = z.infer<typeof TruckSchema>;
export type Drone = z.infer<typeof DroneSchema>;
export type MedicalKit = z.infer<typeof MedicalKitSchema>;
export type ScenarioId = z.infer<typeof ScenarioIdSchema>;
export type Scenario = z.infer<typeof ScenarioSchema>;

export type Overrides = z.infer<typeof OverridesSchema>;
export type DispatchRequest = z.infer<typeof DispatchRequestSchema>;
export type DispatchRequestInput = z.input<typeof DispatchRequestSchema>;
export type AgentName = z.infer<typeof AgentNameSchema>;
export type AgentTraceStep = z.infer<typeof AgentTraceStepSchema>;
export type DroneLeg = z.infer<typeof DroneLegSchema>;
export type Allocation = z.infer<typeof AllocationSchema>;
export type SortieLeg = z.infer<typeof SortieLegSchema>;
export type RelayPlan = z.infer<typeof RelayPlanSchema>;
export type MissionManifest = z.infer<typeof MissionManifestSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type AskRequest = z.infer<typeof AskRequestSchema>;
export type AskRequestInput = z.input<typeof AskRequestSchema>;
export type AskResponse = z.infer<typeof AskResponseSchema>;
export type StormProfile = 'rising' | 'peak' | 'receding';
