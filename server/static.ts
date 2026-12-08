import { extname, join, normalize, sep } from 'node:path';

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/** How the standalone server should answer a static request. */
export type StaticTarget =
  | { kind: 'file'; filePath: string; contentType: string; cacheControl: string }
  | { kind: 'spa'; filePath: string; contentType: string; cacheControl: string }
  | { kind: 'error'; status: 400 | 403 };

/**
 * Maps a request URL onto a file in `distDir`. Hashed build assets are cached for a year; the
 * HTML shell is revalidated. Paths escaping `distDir` are refused, malformed encodings are a 400,
 * and unknown non-asset routes fall back to the SPA shell (`kind: 'spa'`), while a missing hashed
 * asset is reported by the caller as a 404 rather than served HTML under a JS/CSS URL.
 */
export function resolveStatic(url: string | undefined, distDir: string): StaticTarget {
  let urlPath: string;
  try {
    urlPath = decodeURIComponent((url ?? '/').split('?')[0] ?? '/');
  } catch {
    return { kind: 'error', status: 400 };
  }
  const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const filePath = normalize(join(distDir, relative));
  if (!filePath.startsWith(distDir + sep)) return { kind: 'error', status: 403 };

  const isAsset = filePath.includes(`${sep}assets${sep}`);
  const ext = extname(filePath);
  if (isAsset || (ext && ext !== '.html')) {
    return {
      kind: 'file',
      filePath,
      contentType: MIME_TYPES[ext] ?? 'application/octet-stream',
      cacheControl: isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
  }
  return {
    kind: 'spa',
    filePath: join(distDir, 'index.html'),
    contentType: MIME_TYPES['.html'] ?? 'text/html',
    cacheControl: 'no-cache',
  };
}
