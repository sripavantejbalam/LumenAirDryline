import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Handlers } from './handler.js';
import { MAX_BODY_BYTES, SECURITY_HEADERS, clientIpFrom } from './security.js';

/** Oversized bodies are drained up to this multiple of the cap, then the socket is dropped. */
const DRAIN_FACTOR = 16;

export interface ApiOptions {
  /** Trust X-Forwarded-For for rate limiting; enable only behind a proxy that sets it. */
  trustProxy?: boolean;
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

/**
 * Reads the request body, discarding data once it exceeds the cap (the socket is kept alive so a
 * 413 can still be delivered). Resolves null when the body is too large.
 */
export function readBody(req: IncomingMessage, limit = MAX_BODY_BYTES): Promise<string | null> {
  const declared = Number(req.headers['content-length']);
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let overflow = Number.isFinite(declared) && declared > limit;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > limit) overflow = true;
      if (total > limit * DRAIN_FACTOR) {
        req.destroy();
        resolve(null);
      }
      if (!overflow) chunks.push(chunk);
    });
    req.on('end', () => resolve(overflow ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * Routes API requests for the Node standalone server and the Vite dev middleware.
 * Returns `false` when the path is not an API route so the caller can serve static assets.
 */
export async function handleApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  handlers: Handlers,
  { trustProxy = false }: ApiOptions = {},
): Promise<boolean> {
  const path = (req.url ?? '/').split('?')[0];
  if (path === '/api/health' || path === '/healthz') {
    if (req.method !== 'GET') sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET' });
    else {
      const result = handlers.health();
      sendJson(res, result.status, result.body);
    }
    return true;
  }
  if (path !== '/api/dispatch') return false;
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'POST' });
    return true;
  }

  const socketIp = req.socket.remoteAddress ?? 'unknown';
  const ip = trustProxy ? clientIpFrom(req.headers['x-forwarded-for'], socketIp) : socketIp;
  const raw = await readBody(req);
  let body: unknown = {};
  if (raw === null) body = undefined;
  else if (raw.length > 0) {
    try {
      body = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON payload' });
      return true;
    }
  }
  const result = await handlers.dispatch(body, {
    ip,
    bodyBytes: raw === null ? Infinity : Buffer.byteLength(raw),
    origin: req.headers.origin,
    host: req.headers.host,
    contentType: req.headers['content-type'],
  });
  sendJson(res, result.status, result.body);
  return true;
}
