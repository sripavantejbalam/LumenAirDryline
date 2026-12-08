import { z } from 'zod';
import { MAX_NOTE_LENGTH } from '../constants.js';
import { MedicalKitSchema, ScenarioIdSchema } from './scenario.js';

/** Live what-if adjustments the operator can apply from the map or designer. */
export const OverridesSchema = z
  .object({
    blockedEdgeIds: z.array(z.string().trim().min(1).max(32)).max(32).default([]),
    windKmh: z.number().min(0).max(150).optional(),
    windFromDeg: z.number().min(0).lt(360).optional(),
    droneMaxPayloadKg: z.number().min(1).max(20).optional(),
    droneMaxWindKmh: z.number().min(15).max(100).optional(),
    truckMaxWadingM: z.number().min(0.1).max(1.5).optional(),
    multiSortie: z.boolean().optional(),
    stormMinute: z.number().min(0).max(60).optional(),
    stormProfile: z.enum(['rising', 'peak', 'receding']).optional(),
    customKits: z.array(MedicalKitSchema).min(1).max(20).optional(),
  })
  .strict();

/** POST /api/dispatch request body. */
export const DispatchRequestSchema = z
  .object({
    scenarioId: ScenarioIdSchema,
    note: z.string().trim().max(MAX_NOTE_LENGTH).default(''),
    mode: z.enum(['demo', 'live']).default('demo'),
    overrides: OverridesSchema.default({ blockedEdgeIds: [] }),
  })
  .strict();

const ExecutionModeSchema = z.enum(['gemini', 'fallback', 'demo', 'cached']);

export const AgentNameSchema = z.enum([
  'Gale Watch',
  'Haul Planner',
  'Kit Sorter',
  'Link Controller',
]);

/** One step of the multi-agent execution trace. */
export const AgentTraceStepSchema = z.object({
  agent: AgentNameSchema,
  tool: z.string().min(1),
  durationMs: z.number().min(0),
  status: z.enum(['ok', 'warning', 'error']),
  mode: ExecutionModeSchema,
  summary: z.string().min(1),
  note: z.string(),
  tokens: z.object({ input: z.number().int().min(0), output: z.number().int().min(0) }),
});

const TruckLegSchema = z.object({
  path: z.array(z.string()).min(1),
  km: z.number().min(0),
  etaMin: z.number().min(0),
  floodRisk: z.number().min(0).max(1),
});

export const DroneLegSchema = z.object({
  status: z.enum(['ok', 'abort', 'not-required']),
  reason: z.string().nullable(),
  launchNodeId: z.string().nullable(),
  stops: z.array(z.string()),
  km: z.number().min(0),
  flightMin: z.number().min(0),
  batteryUsedPct: z.number().min(0),
  batteryRemainingPct: z.number(),
  avgGroundSpeedKmh: z.number().min(0),
});

export const AllocationSchema = z.object({
  capacityKg: z.number().min(0),
  selected: z.array(MedicalKitSchema),
  deferred: z.array(MedicalKitSchema),
  totalUrgency: z.number().min(0),
  totalWeightKg: z.number().min(0),
});

export const SortieLegSchema = z.object({
  sortieNumber: z.number().int().min(1),
  stops: z.array(z.string()),
  selectedSkus: z.array(z.string()),
  weightKg: z.number().min(0),
  urgency: z.number().min(0),
  km: z.number().min(0),
  flightMin: z.number().min(0),
  batteryUsedPct: z.number().min(0),
  batteryRemainingPct: z.number(),
  startMin: z.number().min(0),
  endMin: z.number().min(0),
});

export const RelayPlanSchema = z.object({
  sorties: z.array(SortieLegSchema),
  totalDeliveredSkus: z.array(z.string()),
  remainingDeferredSkus: z.array(z.string()),
  totalFlightMin: z.number().min(0),
  totalRelayEtaMin: z.number().min(0),
  totalUrgency: z.number().min(0),
});

/** Fully validated mission manifest returned to the operator. */
export const MissionManifestSchema = z.object({
  missionId: z.string().min(1),
  scenarioId: ScenarioIdSchema,
  generatedAt: z.string().min(1),
  mode: ExecutionModeSchema,
  deliveryMode: z.enum(['hybrid', 'truck-only', 'hold']),
  rendezvousNodeId: z.string().nullable(),
  totalEtaMin: z.number().min(0).nullable(),
  truck: TruckLegSchema.nullable(),
  drone: DroneLegSchema,
  allocation: AllocationSchema,
  relay: RelayPlanSchema.optional(),
  conditions: z.object({
    windKmh: z.number().min(0),
    windFromDeg: z.number().min(0),
    blockedEdgeIds: z.array(z.string()),
  }),
  briefing: z.string().min(1),
  trace: z.array(AgentTraceStepSchema).length(4),
});

/** POST /api/ask request body for Commander Q&A. */
export const AskRequestSchema = z
  .object({
    question: z.string().trim().min(1).max(300),
    scenarioId: ScenarioIdSchema,
    mode: z.enum(['demo', 'live']).default('demo'),
    overrides: OverridesSchema.default({ blockedEdgeIds: [] }),
  })
  .strict();

export const AskResponseSchema = z.object({
  answer: z.string().min(1),
  mode: ExecutionModeSchema,
  facts: z.array(z.string()),
});

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  mode: z.enum(['live', 'demo']),
  version: z.string(),
});
