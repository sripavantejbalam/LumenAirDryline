import { getHandlers } from '@lumenair/server/handler';
import { clientIpFrom } from '@lumenair/server/security';
import { header, type VercelRequest, type VercelResponse } from './_lib/vercel.js';

function bodyOf(req: VercelRequest): { body: unknown; bytes: number } | null {
  try {
    const body: unknown = req.body ?? {};
    const declared = Number(header(req, 'content-length'));
    const bytes = Number.isFinite(declared) ? declared : Buffer.byteLength(JSON.stringify(body));
    return { body, bytes };
  } catch {
    return null;
  }
}

/** Vercel function: POST /api/dispatch (thin adapter over the framework-agnostic handler). */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const parsed = bodyOf(req);
  if (!parsed) {
    res.status(400).json({ error: 'Invalid JSON payload' });
    return;
  }
  const result = await getHandlers().dispatch(parsed.body, {
    ip: clientIpFrom(req.headers['x-forwarded-for'], req.socket?.remoteAddress ?? 'unknown'),
    bodyBytes: parsed.bytes,
    origin: header(req, 'origin'),
    host: header(req, 'x-forwarded-host') ?? header(req, 'host'),
    contentType: header(req, 'content-type'),
  });
  res.status(result.status).json(result.body);
}
