import { DispatchRequestSchema } from '../shared/schemas/mission.js';
import type { HealthResponse, MissionManifest } from '../shared/types.js';
import { createGeminiClient, type ModelClient } from './agents/gemini.js';
import { runSwarm } from './agents/orchestrator.js';
import { createCache, type BoundedCache } from './cache.js';
import { readConfig, type ServerConfig } from './config.js';
import {
  createRateLimiter,
  isSameOrigin,
  isWithinBodyLimit,
  newRequestId,
  sanitizedError,
  type RateLimiter,
} from './security.js';

const APP_VERSION = '1.0.0';

interface HandlerResult<T> {
  status: number;
  body: T;
}

interface RequestContext {
  ip: string;
  bodyBytes: number;
  origin?: string;
  host?: string;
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

      if (!isWithinBodyLimit(ctx.bodyBytes)) return fail(413, 'Payload too large');
      if (!isSameOrigin(ctx.origin, ctx.host)) return fail(403, 'Cross-origin request rejected');
      if (!deps.limiter.allow(ctx.ip)) return fail(429, 'Rate limit exceeded');

      const parsed = DispatchRequestSchema.safeParse(rawBody);
      if (!parsed.success) return fail(400, 'Invalid dispatch request');

      const request = parsed.data;
      const effectiveMode = client ? request.mode : 'demo';
      const cacheKey = JSON.stringify({ ...request, mode: effectiveMode });
      const cached = deps.cache.get(cacheKey);
      if (cached) {
        return {
          status: 200,
          body: {
            ...cached,
            mode: 'cached',
            trace: cached.trace.map((t) => ({ ...t, mode: 'cached' as const })),
          },
        };
      }

      try {
        const manifest = await runSwarm(
          { ...request, mode: effectiveMode },
          { client, models: deps.config.models },
        );
        if (manifest.mode !== 'fallback') deps.cache.set(cacheKey, manifest);
        return { status: 200, body: manifest };
      } catch {
        console.error(`[dispatch] request ${requestId} failed`);
        return fail(500, 'Dispatch failed');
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
