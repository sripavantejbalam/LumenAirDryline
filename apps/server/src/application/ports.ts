import type { Content, FunctionCall, FunctionDeclaration } from '@google/genai';

export interface ModelRequest {
  model: string;
  systemInstruction: string;
  contents: Content[];
  tools: FunctionDeclaration[];
  signal: AbortSignal;
}

export interface ModelReply {
  text: string;
  functionCalls: FunctionCall[];
  content: Content | null;
  inputTokens: number;
  outputTokens: number;
}

/** Minimal model-client port so application use-cases can run without infrastructure/network access. */
export interface ModelClient {
  generate: (request: ModelRequest) => Promise<ModelReply>;
}

export interface ModelSettings {
  primary: string;
  fallback: string;
  timeoutMs: number;
}

/**
 * Calls the primary model with a per-call timeout and retries once on the fallback model.
 * Rejects only when both models fail; callers then switch to deterministic fallback output.
 */
export async function generateWithFallback(
  client: ModelClient,
  settings: ModelSettings,
  request: Omit<ModelRequest, 'model' | 'signal'>,
): Promise<ModelReply> {
  try {
    return await client.generate({
      ...request,
      model: settings.primary,
      signal: AbortSignal.timeout(settings.timeoutMs),
    });
  } catch {
    return client.generate({
      ...request,
      model: settings.fallback,
      signal: AbortSignal.timeout(settings.timeoutMs),
    });
  }
}

/** Inclusive code-point ranges: C0 controls (except tab, LF, CR), DEL, and bidi overrides. */
const CONTROL_RANGES: readonly (readonly [number, number])[] = [
  [0x00, 0x08],
  [0x0b, 0x0c],
  [0x0e, 0x1f],
  [0x7f, 0x7f],
  [0x202a, 0x202e],
  [0x2066, 0x2069],
];

function controlChars(): RegExp {
  const body = CONTROL_RANGES.map(([start, end]) => {
    const from = String.fromCodePoint(start);
    if (start === end) return from;
    return `${from}-${String.fromCodePoint(end)}`;
  }).join('');
  return new RegExp(`[${body}]`, 'g');
}

const CONTROL_CHARS = controlChars();
const DELIMITER_TOKENS = /<\/?\s*untrusted_operator_note\s*>/gi;

/**
 * Prompt-injection boundary: strips control/bidi characters, neutralises any attempt to close the
 * delimiter, and wraps the text so model prompts can treat it strictly as data.
 */
export function wrapUntrusted(text: string): string {
  const cleaned = text.replace(CONTROL_CHARS, '').replace(DELIMITER_TOKENS, '[removed-tag]').trim();
  return `<untrusted_operator_note>\n${cleaned || '(none)'}\n</untrusted_operator_note>`;
}
