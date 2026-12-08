// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import dispatchFn from '../api/dispatch';
import healthFn from '../api/health';
import { createHandlers } from '@lumenair/server/handler';
import { handleApiRequest, type ApiOptions } from '@lumenair/server/http';
import { createRateLimiter, isJsonContentType } from '@lumenair/server/security';
import { resolveStatic } from '@lumenair/server/static';

vi.stubEnv('GEMINI_API_KEY', '');
const valid = { scenarioId: 'monsoon-surge', mode: 'demo' };

describe('content-type gate', () => {
  it('accepts JSON (with parameters) or no header, rejects form encodings', () => {
    expect(isJsonContentType(undefined)).toBe(true);
    expect(isJsonContentType('application/json')).toBe(true);
    expect(isJsonContentType('Application/JSON; charset=utf-8')).toBe(true);
    expect(isJsonContentType('text/plain')).toBe(false);
    expect(isJsonContentType('application/x-www-form-urlencoded')).toBe(false);
    expect(isJsonContentType('multipart/form-data; boundary=x')).toBe(false);
  });

  it('returns 415 from the handler for non-JSON bodies', async () => {
    const h = createHandlers();
    const res = await h.dispatch(valid, { ip: 'ct', bodyBytes: 10, contentType: 'text/plain' });
    expect(res.status).toBe(415);
    expect(res.body).toMatchObject({ error: 'Content-Type must be application/json' });
  });
});

async function startServer(options: ApiOptions, maxRequests: number) {
  const handlers = createHandlers({
    limiter: createRateLimiter({ maxRequests, windowMs: 60_000 }),
  });
  const server = createServer((req, res) => {
    void handleApiRequest(req, res, handlers, options).then((handled) => {
      if (!handled) res.writeHead(404).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${port}` };
}

const post = (base: string, headers: Record<string, string>) =>
  fetch(`${base}/api/dispatch`, { method: 'POST', body: JSON.stringify(valid), headers });

describe('Node adapter hardening', () => {
  let plain: { server: Server; base: string };
  let proxied: { server: Server; base: string };
  beforeAll(async () => {
    plain = await startServer({}, 1);
    proxied = await startServer({ trustProxy: true }, 1);
  });
  afterAll(async () => {
    for (const { server } of [plain, proxied]) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('ignores spoofed X-Forwarded-For unless a trusted proxy is configured', async () => {
    const json = { 'content-type': 'application/json' };
    expect((await post(plain.base, { ...json, 'x-forwarded-for': '1.1.1.1' })).status).toBe(200);
    expect((await post(plain.base, { ...json, 'x-forwarded-for': '2.2.2.2' })).status).toBe(429);
    expect((await post(proxied.base, { ...json, 'x-forwarded-for': '1.1.1.1' })).status).toBe(200);
    expect((await post(proxied.base, { ...json, 'x-forwarded-for': '2.2.2.2' })).status).toBe(200);
  });

  it('rejects text/plain posts and advertises allowed methods on 405', async () => {
    expect((await post(proxied.base, { 'content-type': 'text/plain' })).status).toBe(415);
    const get = await fetch(`${plain.base}/api/dispatch`);
    expect(get.status).toBe(405);
    expect(get.headers.get('allow')).toBe('POST');
    const health = await fetch(`${plain.base}/api/health`, { method: 'POST' });
    expect(health.headers.get('allow')).toBe('GET');
  });
});

describe('Vercel adapter hardening', () => {
  const mockRes = () => {
    const out = { status: 0, headers: {} as Record<string, string> };
    const res = {
      status(code: number) {
        out.status = code;
        return res;
      },
      setHeader(k: string, v: string) {
        out.headers[k] = v;
      },
      json() {},
    };
    return { res, out };
  };

  it('sends Allow on 405 and 415 for non-JSON', async () => {
    const a = mockRes();
    await dispatchFn({ method: 'PUT', headers: {} }, a.res);
    expect(a.out).toMatchObject({ status: 405, headers: { Allow: 'POST' } });
    const b = mockRes();
    healthFn({ method: 'POST', headers: {} }, b.res);
    expect(b.out).toMatchObject({ status: 405, headers: { Allow: 'GET' } });
    const c = mockRes();
    await dispatchFn(
      { method: 'POST', body: valid, headers: { 'content-type': 'text/plain' } },
      c.res,
    );
    expect(c.out.status).toBe(415);
  });
});

describe('static file resolution', () => {
  const dist = join(sep, 'srv', 'dist');

  it('serves the SPA shell for routes and the root', () => {
    for (const url of ['/', '/missions/42', undefined]) {
      expect(resolveStatic(url, dist)).toMatchObject({
        kind: 'spa',
        filePath: join(dist, 'index.html'),
        cacheControl: 'no-cache',
      });
    }
  });

  it('serves hashed assets immutably with the right type', () => {
    expect(resolveStatic('/assets/app-abc.js?v=1', dist)).toMatchObject({
      kind: 'file',
      contentType: 'application/javascript; charset=utf-8',
      cacheControl: 'public, max-age=31536000, immutable',
    });
    expect(resolveStatic('/assets/font.woff2', dist)).toMatchObject({ contentType: 'font/woff2' });
    expect(resolveStatic('/assets/blob.bin', dist)).toMatchObject({
      contentType: 'application/octet-stream',
    });
    expect(resolveStatic('/favicon.svg', dist)).toMatchObject({
      kind: 'file',
      cacheControl: 'no-cache',
    });
  });

  it('refuses traversal and malformed encodings', () => {
    expect(resolveStatic('/../../etc/passwd', dist)).toEqual({ kind: 'error', status: 403 });
    expect(resolveStatic('/%2e%2e/%2e%2e/etc/passwd', dist)).toEqual({
      kind: 'error',
      status: 403,
    });
    expect(resolveStatic('/%E0%A4%A', dist)).toEqual({ kind: 'error', status: 400 });
  });
});
