// @vitest-environment node
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PassThrough } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import dispatchFn from '../api/dispatch';
import healthFn from '../api/health';
import { createHandlers } from '@lumenair/server/handler';
import { handleApiRequest, readBody } from '@lumenair/server/http';

vi.stubEnv('GEMINI_API_KEY', '');
const valid = { scenarioId: 'monsoon-surge', mode: 'demo' };

describe('Node HTTP adapter', () => {
  let server: Server;
  let base = '';
  beforeAll(async () => {
    const handlers = createHandlers();
    server = createServer((req, res) => {
      void handleApiRequest(req, res, handlers).then((handled) => {
        if (!handled) res.writeHead(404).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('serves health with security headers', async () => {
    for (const path of ['/api/health', '/healthz']) {
      const res = await fetch(base + path);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    }
    expect((await fetch(`${base}/api/health`, { method: 'POST' })).status).toBe(405);
  });

  it('dispatches, validates JSON and caps body size', async () => {
    const post = (body: string) =>
      fetch(`${base}/api/dispatch`, {
        method: 'POST',
        body,
        headers: { 'content-type': 'application/json' },
      });
    expect((await post(JSON.stringify(valid))).status).toBe(200);
    expect((await post('{oops')).status).toBe(400);
    expect((await post('')).status).toBe(400);
    expect((await post(JSON.stringify({ ...valid, note: 'x'.repeat(5000) }))).status).toBe(413);
    expect((await fetch(`${base}/api/dispatch`)).status).toBe(405);
    expect((await fetch(`${base}/other`)).status).toBe(404);
  });
});

describe('body reader', () => {
  it('drops the connection once a body exceeds the drain ceiling', async () => {
    const stream = Object.assign(new PassThrough(), { headers: {} }) as unknown as IncomingMessage;
    const pending = readBody(stream, 10);
    (stream as unknown as PassThrough).write(Buffer.alloc(200));
    expect(await pending).toBeNull();
  });

  it('rejects early on an oversized Content-Length', async () => {
    const stream = Object.assign(new PassThrough(), { headers: { 'content-length': '99' } });
    const pending = readBody(stream as unknown as IncomingMessage, 10);
    stream.end('{}');
    expect(await pending).toBeNull();
  });
});

describe('Vercel adapters', () => {
  const mockRes = () => {
    const out = { status: 0, body: undefined as unknown, headers: {} as Record<string, string> };
    const res = {
      status(code: number) {
        out.status = code;
        return res;
      },
      setHeader(k: string, v: string) {
        out.headers[k] = v;
      },
      json(b: unknown) {
        out.body = b;
      },
    };
    return { res, out };
  };

  it('handles /api/health', () => {
    const a = mockRes();
    healthFn({ method: 'GET', headers: {} }, a.res);
    expect(a.out).toMatchObject({ status: 200, headers: { 'Cache-Control': 'no-store' } });
    const b = mockRes();
    healthFn({ method: 'DELETE', headers: {} }, b.res);
    expect(b.out.status).toBe(405);
  });

  it('handles /api/dispatch', async () => {
    const a = mockRes();
    await dispatchFn(
      {
        method: 'POST',
        body: valid,
        headers: { 'x-forwarded-for': '7.7.7.7', host: 'app.dev', origin: 'https://app.dev' },
      },
      a.res,
    );
    expect(a.out.status).toBe(200);
    const b = mockRes();
    await dispatchFn({ method: 'GET', headers: {} }, b.res);
    expect(b.out.status).toBe(405);
    const c = mockRes();
    await dispatchFn(
      {
        method: 'POST',
        body: valid,
        headers: { 'content-length': '9000' },
        socket: { remoteAddress: '8.8.8.8' },
      },
      c.res,
    );
    expect(c.out.status).toBe(413);
    const d = mockRes();
    const throwing = {
      method: 'POST',
      headers: {},
      get body(): unknown {
        throw new Error('bad json');
      },
    };
    await dispatchFn(throwing, d.res);
    expect(d.out.status).toBe(400);
  });
});
