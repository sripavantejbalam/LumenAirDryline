import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { getHandlers } from './handler.js';
import { handleApiRequest } from './http.js';
import { SECURITY_HEADERS } from './security.js';

const PORT = Number(process.env.PORT ?? '8080');
const DIST_DIR = join(process.cwd(), 'dist');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const server = createServer((req, res) => {
  void (async () => {
    try {
      if (await handleApiRequest(req, res, getHandlers())) return;
      const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
      const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const filePath = normalize(join(DIST_DIR, relative));
      if (!filePath.startsWith(DIST_DIR + sep)) {
        res.writeHead(403, SECURITY_HEADERS).end('Forbidden');
        return;
      }
      const isAsset = filePath.includes(`${sep}assets${sep}`);
      const content = await readFile(filePath).catch(() => readFile(join(DIST_DIR, 'index.html')));
      const type = MIME_TYPES[extname(filePath)] ?? 'text/html; charset=utf-8';
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': type,
        'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
      });
      res.end(content);
    } catch {
      if (!res.headersSent) res.writeHead(500, SECURITY_HEADERS);
      res.end();
    }
  })();
});

server.listen(PORT, () => {
  console.log(`MedAir & RoadSync listening on port ${PORT}`);
});
