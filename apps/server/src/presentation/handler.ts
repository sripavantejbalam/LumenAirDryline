import { AskRequestSchema, DispatchRequestSchema } from '@lumenair/core/schemas/mission';
import type {
  AskResponse,
  DispatchRequest,
  HealthResponse,
  MissionManifest,
} from '@lumenair/core/types';
import type { ModelClient } from '../application/ports.js';
import { runSwarm } from '../application/agents/orchestrator.js';
import { answerCommanderQuestion } from '../application/agents/qa.js';
import { runSwarmStream, type StreamEvent } from '../application/agents/stream.js';
import { createCache, type BoundedCache } from '../infrastructure/cache.js';
import { readConfig, type ServerConfig } from '../infrastructure/config.js';
import { createGeminiClient } from '../infrastructure/gemini.js';
import {
  createRateLimiter,
  isJsonContentType,
  isSameOrigin,
  isWithinBodyLimit,
  newRequestId,
  sanitizedError,
  type RateLimiter,
} from '../infrastructure/security.js';

const APP_VERSION = '1.0.0';

/**
 * Canonical cache key: field order is fixed and blocked edges are de-duplicated and sorted, so
 * equivalent what-if requests (e.g. the same roads closed in a different order) share one entry.
 */
export function dispatchCacheKey(request: DispatchRequest): string {
  const { scenarioId, mode, note, overrides } = request;
  const blocked = [...new Set(overrides.blockedEdgeIds)].sort();
  return JSON.stringify([
    scenarioId,
    mode,
    note,
    overrides.windKmh ?? null,
    overrides.windFromDeg ?? null,
    overrides.droneMaxPayloadKg ?? null,
    overrides.droneMaxWindKmh ?? null,
    overrides.truckMaxWadingM ?? null,
    Boolean(overrides.multiSortie),
    overrides.stormMinute ?? 0,
    overrides.stormProfile ?? null,
    overrides.customKits ?? null,
    blocked,
  ]);
}

function rejectRequest(
  ctx: RequestContext,
  limiter: RateLimiter,
): { status: number; message: string } | null {
  if (!isWithinBodyLimit(ctx.bodyBytes)) return { status: 413, message: 'Payload too large' };
  if (!isJsonContentType(ctx.contentType)) {
    return { status: 415, message: 'Content-Type must be application/json' };
  }
  if (!isSameOrigin(ctx.origin, ctx.host)) {
    return { status: 403, message: 'Cross-origin request rejected' };
  }
  if (!limiter.allow(ctx.ip)) return { status: 429, message: 'Rate limit exceeded' };
  return null;
}

function asCached(manifest: MissionManifest): MissionManifest {
  return {
    ...manifest,
    mode: 'cached',
    trace: manifest.trace.map((t) => ({ ...t, mode: 'cached' as const })),
  };
}

interface HandlerResult<T> {
  status: number;
  body: T;
}

interface RequestContext {
  ip: string;
  bodyBytes: number;
  origin?: string;
  host?: string;
  /** Request Content-Type; when present it must be JSON (blocks form-encoded cross-site posts). */
  contentType?: string;
}

type ErrorBody = { error: string; requestId: string };

interface HandlerDeps {
  config: ServerConfig;
  clientFactory: (apiKey: string) => ModelClient;
  limiter: RateLimiter;
  cache: BoundedCache<MissionManifest>;
}

export interface Handlers {
  health: () => HandlerResult<HealthResponse>;
  dispatch: (
    rawBody: unknown,
    ctx: RequestContext,
  ) => Promise<HandlerResult<MissionManifest | ErrorBody>>;
  dispatchStream: (
    rawBody: unknown,
    ctx: RequestContext,
    emit: (event: StreamEvent) => void,
  ) => Promise<HandlerResult<MissionManifest | ErrorBody>>;
  ask: (rawBody: unknown, ctx: RequestContext) => Promise<HandlerResult<AskResponse | ErrorBody>>;
}

/** Builds the framework-agnostic HTTP handlers; dependencies are injectable for testing. */
export function createHandlers(overrides: Partial<HandlerDeps> = {}): Handlers {
  const deps: HandlerDeps = {
    config: overrides.config ?? readConfig(),
    clientFactory: overrides.clientFactory ?? createGeminiClient,
    limiter: overrides.limiter ?? createRateLimiter({ maxRequests: 20, windowMs: 60_000 }),
    cache: overrides.cache ?? createCache<MissionManifest>({ ttlMs: 60_000, maxEntries: 200 }),
  };
  const client = deps.config.apiKey ? deps.clientFactory(deps.config.apiKey) : null;
  /** Single-flight: concurrent identical dispatches share one swarm run instead of racing. */
  const inFlight = new Map<string, Promise<MissionManifest>>();

  const runOnce = (key: string, request: DispatchRequest): Promise<MissionManifest> => {
    const pending = inFlight.get(key);
    if (pending) return pending.then(asCached);
    const run = runSwarm(request, { client, models: deps.config.models })
      .then((manifest) => {
        if (manifest.mode !== 'fallback') deps.cache.set(key, manifest);
        return manifest;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, run);
    return run;
  };

  return {
    health: () => ({
      status: 200,
      body: { status: 'ok', mode: client ? 'live' : 'demo', version: APP_VERSION },
    }),

    async dispatch(rawBody, ctx) {
      const requestId = newRequestId();
      const fail = (status: number, message: string) => ({
        status,
        body: sanitizedError(message, requestId),
      });

      const rejected = rejectRequest(ctx, deps.limiter);
      if (rejected) return fail(rejected.status, rejected.message);

      const parsed = DispatchRequestSchema.safeParse(rawBody);
      if (!parsed.success) return fail(400, 'Invalid dispatch request');

      const request: DispatchRequest = {
        ...parsed.data,
        mode: client ? parsed.data.mode : 'demo',
      };
      const cacheKey = dispatchCacheKey(request);
      const cached = deps.cache.get(cacheKey);
      if (cached) return { status: 200, body: asCached(cached) };

      try {
        return { status: 200, body: await runOnce(cacheKey, request) };
      } catch {
        console.error(`[dispatch] request ${requestId} failed`);
        return fail(500, 'Dispatch failed');
      }
    },

    async dispatchStream(rawBody, ctx, emit) {
      const requestId = newRequestId();
      const fail = (status: number, message: string) => ({
        status,
        body: sanitizedError(message, requestId),
      });
      const rejected = rejectRequest(ctx, deps.limiter);
      if (rejected) return fail(rejected.status, rejected.message);
      const parsed = DispatchRequestSchema.safeParse(rawBody);
      if (!parsed.success) return fail(400, 'Invalid dispatch request');

      const request: DispatchRequest = { ...parsed.data, mode: client ? parsed.data.mode : 'demo' };
      try {
        const manifest = await runSwarmStream(
          request,
          { client, models: deps.config.models },
          emit,
        );
        return { status: 200, body: manifest };
      } catch {
        return fail(500, 'Stream dispatch failed');
      }
    },

    async ask(rawBody, ctx) {
      const requestId = newRequestId();
      const fail = (status: number, message: string) => ({
        status,
        body: sanitizedError(message, requestId),
      });
      const rejected = rejectRequest(ctx, deps.limiter);
      if (rejected) return fail(rejected.status, rejected.message);
      const parsed = AskRequestSchema.safeParse(rawBody);
      if (!parsed.success) return fail(400, 'Invalid ask request');

      const request = { ...parsed.data, mode: client ? parsed.data.mode : 'demo' };
      try {
        return {
          status: 200,
          body: await answerCommanderQuestion(request, { client, models: deps.config.models }),
        };
      } catch {
        return fail(500, 'Commander Q&A failed');
      }
    },
  };
}

let defaultHandlers: Handlers | null = null;

/** Lazily-created process-wide handlers (shared cache and rate limiter). */
export function getHandlers(): Handlers {
  defaultHandlers ??= createHandlers();
  return defaultHandlers;
}
