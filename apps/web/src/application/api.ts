import type {
  AgentName,
  AgentTraceStep,
  AskRequestInput,
  AskResponse,
  DispatchRequestInput,
  HealthResponse,
  MissionManifest,
} from '@lumenair/core/types';

export type StreamEvent =
  | { type: 'agent:start'; agent: AgentName }
  | { type: 'agent:done'; step: AgentTraceStep }
  | { type: 'manifest:ready'; manifest: MissionManifest };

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

/** POST /api/ask (Commander Q&A). */
export async function postAsk(
  request: AskRequestInput,
  signal?: AbortSignal,
): Promise<AskResponse> {
  const res = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
  return parse<AskResponse>(res);
}

function processSseFrame(
  frame: string,
  onEvent: (event: StreamEvent) => void,
): MissionManifest | null {
  const dataLine = frame.split('\n').find((l) => l.startsWith('data: '));
  if (!dataLine) return null;
  const event = JSON.parse(dataLine.slice(6)) as StreamEvent | { error?: string };
  if ('error' in event && event.error) throw new ApiError(event.error, 500);
  if ('type' in event) {
    onEvent(event);
    if (event.type === 'manifest:ready') return event.manifest;
  }
  return null;
}

/** POST /api/dispatch/stream (SSE). */
export async function streamDispatch(
  request: DispatchRequestInput,
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<MissionManifest> {
  const res = await fetch('/api/dispatch/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
  if (!res.ok || !res.body) return parse<MissionManifest>(res);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalManifest: MissionManifest | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';
    for (const frame of frames) {
      finalManifest = processSseFrame(frame, onEvent) ?? finalManifest;
    }
  }
  if (!finalManifest) throw new ApiError('Stream ended without manifest', 500);
  return finalManifest;
}
