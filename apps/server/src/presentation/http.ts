import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Handlers } from './handler.js';
import { MAX_BODY_BYTES, SECURITY_HEADERS, clientIpFrom } from '../infrastructure/security.js';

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

function serveHealth(req: IncomingMessage, res: ServerResponse, handlers: Handlers): void {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET' });
    return;
  }
  const result = handlers.health();
  sendJson(res, result.status, result.body);
}

function parseDispatchBody(raw: string | null): { ok: true; body: unknown } | { ok: false } {
  if (raw === null || raw.length === 0) return { ok: true, body: raw === null ? undefined : {} };
  try {
    return { ok: true, body: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false };
  }
}

function buildRequestCtx(req: IncomingMessage, raw: string | null, trustProxy: boolean) {
  const socketIp = req.socket.remoteAddress ? req.socket.remoteAddress : 'unknown';
  return {
    ip: trustProxy ? clientIpFrom(req.headers['x-forwarded-for'], socketIp) : socketIp,
    bodyBytes: raw === null ? Infinity : Buffer.byteLength(raw),
    origin: req.headers.origin,
    host: req.headers.host,
    contentType: req.headers['content-type'],
  };
}

async function handleStreamDispatch(
  req: IncomingMessage,
  res: ServerResponse,
  handlers: Handlers,
  trustProxy: boolean,
): Promise<void> {
  const raw = await readBody(req);
  const parsed = parseDispatchBody(raw);
  if (!parsed.ok) {
    sendJson(res, 400, { error: 'Invalid JSON payload' });
    return;
  }
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  const result = await handlers.dispatchStream(
    parsed.body,
    buildRequestCtx(req, raw, trustProxy),
    (event) => {
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    },
  );
  if (result.status !== 200) {
    res.write(`event: error\ndata: ${JSON.stringify(result.body)}\n\n`);
  }
  res.end();
}

async function routePostApi(
  path: string,
  req: IncomingMessage,
  res: ServerResponse,
  handlers: Handlers,
  trustProxy: boolean,
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'POST' });
    return;
  }
  if (path === '/api/dispatch/stream') {
    await handleStreamDispatch(req, res, handlers, trustProxy);
    return;
  }
  const raw = await readBody(req);
  const parsed = parseDispatchBody(raw);
  if (!parsed.ok) {
    sendJson(res, 400, { error: 'Invalid JSON payload' });
    return;
  }
  const ctx = buildRequestCtx(req, raw, trustProxy);
  const result =
    path === '/api/ask'
      ? await handlers.ask(parsed.body, ctx)
      : await handlers.dispatch(parsed.body, ctx);
  sendJson(res, result.status, result.body);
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
  const url = req.url ? req.url : '/';
  const path = url.split('?')[0] ?? '/';
  if (path === '/api/health' || path === '/healthz') {
    serveHealth(req, res, handlers);
    return true;
  }
  if (path !== '/api/dispatch' && path !== '/api/dispatch/stream' && path !== '/api/ask') {
    return false;
  }
  await routePostApi(path, req, res, handlers, trustProxy);
  return true;
}
