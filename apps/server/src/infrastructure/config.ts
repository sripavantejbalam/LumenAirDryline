import type { ModelSettings } from '../application/ports.js';

export interface ServerConfig {
  apiKey: string | null;
  models: ModelSettings;
}

/** Reads server-only configuration from the environment at call time (never bundled to the client). */
export function readConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const apiKey = env.GEMINI_API_KEY?.trim();
  const timeoutMs = Number(env.GEMINI_TIMEOUT_MS ?? '15000');
  return {
    apiKey: apiKey ? apiKey : null,
    models: {
      primary: env.GEMINI_PRIMARY_MODEL?.trim() || 'gemini-3.5-flash-lite',
      fallback: env.GEMINI_FALLBACK_MODEL?.trim() || 'gemini-3.5-flash',
      timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 15000,
    },
  };
}
