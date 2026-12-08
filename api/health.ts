import { getHandlers } from '@lumenair/server/handler';
import type { VercelRequest, VercelResponse } from './_lib/vercel.js';

/** Vercel function: GET /api/health. */
export default function handler(req: VercelRequest, res: VercelResponse): void {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const result = getHandlers().health();
  res.status(result.status).json(result.body);
}
