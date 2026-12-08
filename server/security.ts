import { randomUUID } from 'node:crypto';

/** Hard cap on request body size for /api/dispatch. */
export const MAX_BODY_BYTES = 4096;

/** Response headers applied to every response served by the standalone server. */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

export interface RateLimiter {
  allow: (key: string) => boolean;
}

interface RateLimitOptions {
  maxRequests: number;
  windowMs: number;
  maxKeys?: number;
  now?: () => number;
}

/**
 * Per-key sliding-window rate limiter. Each key stores at most `maxRequests` timestamps and the
 * key table is bounded (oldest key evicted) so memory stays constant under IP-spraying.
 */
export function createRateLimiter({
  maxRequests,
  windowMs,
  maxKeys = 10_000,
  now = Date.now,
}: RateLimitOptions): RateLimiter {
  const hits = new Map<string, number[]>();
  return {
    allow(key) {
      const t = now();
      const recent = hits.get(key) ?? [];
      // Timestamps are appended in order, so expired ones are always at the front.
      let expired = 0;
      while (expired < recent.length && t - (recent[expired] ?? t) >= windowMs) expired += 1;
      if (expired > 0) recent.splice(0, expired);
      hits.delete(key);
      const allowed = recent.length < maxRequests;
      if (allowed) recent.push(t);
      hits.set(key, recent);
      if (hits.size > maxKeys) {
        const oldest = hits.keys().next();
        if (!oldest.done) hits.delete(oldest.value);
      }
      return allowed;
    },
  };
}

/** True when the body (measured in UTF-8 bytes) is within the cap. */
export function isWithinBodyLimit(byteLength: number, limit = MAX_BODY_BYTES): boolean {
  return Number.isFinite(byteLength) && byteLength >= 0 && byteLength <= limit;
}

// eslint-disable-next-line no-control-regex -- intentionally strips control and bidi characters
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;
const DELIMITER_TOKENS = /<\/?\s*untrusted_operator_note\s*>/gi;

/**
 * Prompt-injection boundary: strips control/bidi characters, neutralises any attempt to close the
 * delimiter, and wraps the text so model prompts can treat it strictly as data.
 */
export function wrapUntrusted(text: string): string {
  const cleaned = text.replace(CONTROL_CHARS, '').replace(DELIMITER_TOKENS, '[removed-tag]').trim();
  return `<untrusted_operator_note>\n${cleaned || '(none)'}\n</untrusted_operator_note>`;
}

/**
 * Same-origin guard for browser requests. Requests without an Origin header (curl, server-to-server)
 * are allowed; otherwise the Origin host must equal the Host header.
 */
export function isSameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * True when the Content-Type is JSON or absent (non-browser clients). Browsers can send
 * `text/plain`, `multipart/form-data` and `application/x-www-form-urlencoded` cross-site without a
 * CORS preflight, so rejecting them closes that CSRF path.
 */
export function isJsonContentType(contentType: string | undefined): boolean {
  if (contentType === undefined) return true;
  const mediaType = contentType.split(';')[0]?.trim().toLowerCase();
  return mediaType === 'application/json';
}

/** Generates a correlation id for logs and client-visible errors. */
export function newRequestId(): string {
  return randomUUID();
}

/** Generic, non-leaking error body. Internal details are never returned to the client. */
export function sanitizedError(
  message: string,
  requestId: string,
): { error: string; requestId: string } {
  return { error: message, requestId };
}

/**
 * Extracts the first client IP from X-Forwarded-For, falling back to the socket address.
 * Only call this behind a proxy that overwrites the header (Vercel does, or TRUST_PROXY=1);
 * otherwise clients could rotate fake IPs to dodge the rate limiter.
 */
export function clientIpFrom(forwarded: string | string[] | undefined, fallback: string): string {
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const first = raw?.split(',')[0]?.trim();
  return first && first.length <= 64 ? first : fallback;
}
