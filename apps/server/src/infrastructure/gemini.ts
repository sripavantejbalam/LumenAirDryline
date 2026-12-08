import { GoogleGenAI } from '@google/genai';
import type { ModelClient } from '../application/ports.js';

export {
  generateWithFallback,
  type ModelClient,
  type ModelReply,
  type ModelRequest,
  type ModelSettings,
} from '../application/ports.js';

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
