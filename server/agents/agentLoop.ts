import type { Content } from '@google/genai';
import { generateWithFallback, type ModelClient, type ModelSettings } from './gemini.js';
import {
  buildSystemInstruction,
  buildUserPrompt,
  toolDeclaration,
  type AgentSpec,
} from './prompts.js';

/** Hard upper bound on model turns per agent. */
export const MAX_AGENT_TURNS = 5;
const MAX_NOTE_CHARS = 400;

export interface AgentLoopResult {
  note: string;
  mode: 'gemini' | 'fallback';
  inputTokens: number;
  outputTokens: number;
}

/**
 * Bounded tool-calling loop for one agent. The model may only call its own tool, whose result is
 * the precomputed deterministic JSON; the model contributes narrative text only. Any failure,
 * an unknown tool or exhausting the turn budget yields a `fallback` result.
 */
export async function runAgentLoop(
  client: ModelClient,
  settings: ModelSettings,
  spec: AgentSpec,
  toolResult: unknown,
  wrappedNote: string,
): Promise<AgentLoopResult> {
  const contents: Content[] = [
    { role: 'user', parts: [{ text: buildUserPrompt(spec, wrappedNote) }] },
  ];
  const usage = { inputTokens: 0, outputTokens: 0 };
  const fail = (): AgentLoopResult => ({ note: '', mode: 'fallback', ...usage });

  try {
    for (let turn = 0; turn < MAX_AGENT_TURNS; turn += 1) {
      const reply = await generateWithFallback(client, settings, {
        systemInstruction: buildSystemInstruction(spec),
        contents,
        tools: [toolDeclaration(spec)],
      });
      usage.inputTokens += reply.inputTokens;
      usage.outputTokens += reply.outputTokens;

      if (reply.functionCalls.length === 0) {
        const note = reply.text.trim().slice(0, MAX_NOTE_CHARS);
        return note ? { note, mode: 'gemini', ...usage } : fail();
      }
      if (reply.functionCalls.some((call) => call.name !== spec.tool)) return fail();

      contents.push(
        reply.content ?? {
          role: 'model',
          parts: reply.functionCalls.map((functionCall) => ({ functionCall })),
        },
      );
      contents.push({
        role: 'user',
        parts: reply.functionCalls.map((call) => ({
          functionResponse: { id: call.id, name: spec.tool, response: { output: toolResult } },
        })),
      });
    }
  } catch {
    return fail();
  }
  return fail();
}
