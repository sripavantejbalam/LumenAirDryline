import { z } from 'zod';
import { MAX_NOTE_LENGTH } from '../constants.js';
import { MedicalKitSchema, ScenarioIdSchema } from './scenario.js';

/** Live what-if adjustments the operator can apply from the map. */
export const OverridesSchema = z
  .object({
    blockedEdgeIds: z.array(z.string().trim().min(1).max(32)).max(32).default([]),
    windKmh: z.number().min(0).max(150).optional(),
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
  'Surface & Aloft Weather Agent',
  'Hybrid Fleet Tracker',
  'Medical Kit Broker',
  'Rendezvous Coordinator',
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
  conditions: z.object({
    windKmh: z.number().min(0),
    windFromDeg: z.number().min(0),
    blockedEdgeIds: z.array(z.string()),
  }),
  briefing: z.string().min(1),
  trace: z.array(AgentTraceStepSchema).length(4),
});

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  mode: z.enum(['live', 'demo']),
  version: z.string(),
});
