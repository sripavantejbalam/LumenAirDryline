import {
  GoogleGenAI,
  type Content,
  type FunctionCall,
  type FunctionDeclaration,
} from '@google/genai';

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

/** Minimal model-client seam so the orchestrator can be tested without network access. */
export interface ModelClient {
  generate: (request: ModelRequest) => Promise<ModelReply>;
}

/** Wraps the official `@google/genai` SDK (server-side only; the key never reaches the browser). */
export function createGeminiClient(apiKey: string): ModelClient {
  const ai = new GoogleGenAI({ apiKey });
  return {
    async generate({ model, systemInstruction, contents, tools, signal }) {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: tools }],
          temperature: 0.2,
          maxOutputTokens: 256,
          abortSignal: signal,
        },
      });
      return {
        text: response.text ?? '',
        functionCalls: response.functionCalls ?? [],
        content: response.candidates?.[0]?.content ?? null,
        inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
      };
    },
  };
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
