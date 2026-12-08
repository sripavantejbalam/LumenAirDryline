import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { getHandlers } from './handler.js';
import { handleApiRequest } from './http.js';
import { SECURITY_HEADERS } from '../infrastructure/security.js';
import { resolveStatic } from '../infrastructure/static.js';

const PORT = Number(process.env.PORT ?? '8080');
const DIST_DIR = join(process.cwd(), 'dist');
/** Set TRUST_PROXY=1 only when running behind a reverse proxy that overwrites X-Forwarded-For. */
const TRUST_PROXY = process.env.TRUST_PROXY === '1';

const server = createServer((req, res) => {
  void (async () => {
    try {
      if (await handleApiRequest(req, res, getHandlers(), { trustProxy: TRUST_PROXY })) return;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { ...SECURITY_HEADERS, Allow: 'GET, HEAD' }).end();
        return;
      }
      const target = resolveStatic(req.url, DIST_DIR);
      if (target.kind === 'error') {
        res.writeHead(target.status, SECURITY_HEADERS).end();
        return;
      }
      const content = await readFile(target.filePath).catch(() => null);
      if (!content) {
        res.writeHead(404, SECURITY_HEADERS).end('Not found');
        return;
      }
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': target.contentType,
        'Cache-Control': target.cacheControl,
      });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch {
      if (!res.headersSent) res.writeHead(500, SECURITY_HEADERS);
      res.end();
    }
  })();
});

server.listen(PORT, () => {
  console.log(`LumenAir & Dryline listening on port ${PORT}`);
});
