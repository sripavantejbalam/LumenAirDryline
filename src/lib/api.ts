import type { DispatchRequestInput, HealthResponse, MissionManifest } from '../../shared/types';

/** Error raised for non-2xx API responses, carrying a user-safe message. */
class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function parse<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as { error?: string; requestId?: string };
  if (!res.ok) {
    const ref = body.requestId ? ` (ref ${body.requestId.slice(0, 8)})` : '';
    throw new ApiError(`${body.error ?? 'Request failed'}${ref}`, res.status);
  }
  return body as T;
}

/** POST /api/dispatch. */
export async function postDispatch(
  request: DispatchRequestInput,
  signal?: AbortSignal,
): Promise<MissionManifest> {
  const res = await fetch('/api/dispatch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
  return parse<MissionManifest>(res);
}

/** GET /api/health. */
export async function getHealth(): Promise<HealthResponse> {
  return parse<HealthResponse>(await fetch('/api/health'));
}
