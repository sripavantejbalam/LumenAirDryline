import { vi, type Mock } from 'vitest';
import type { ModelClient, ModelReply, ModelRequest } from '@lumenair/server/agents/gemini';

export const reply = (partial: Partial<ModelReply>): ModelReply => ({
  text: '',
  functionCalls: [],
  content: null,
  inputTokens: 10,
  outputTokens: 5,
  ...partial,
});

/** Model that calls its tool on the first turn, then narrates. */
export function scriptedClient(
  behaviour: (req: ModelRequest) => ModelReply | Promise<ModelReply> = (req) =>
    req.contents.length === 1
      ? reply({ functionCalls: [{ name: req.tools[0]?.name, id: 'c1', args: {} }] })
      : reply({ text: `Briefing from ${req.tools[0]?.name}` }),
): ModelClient & { generate: Mock<ModelClient['generate']> } {
  return { generate: vi.fn<ModelClient['generate']>(async (req) => behaviour(req)) };
}

export const models = { primary: 'primary-model', fallback: 'fallback-model', timeoutMs: 1000 };
