import { useState } from 'react';
import type { AskResponse, Overrides, ScenarioId } from '@lumenair/core/types';
import { postAsk } from '../../application/api';
import type { DispatchMode } from './ScenarioControls';

interface CommanderQaProps {
  scenarioId: ScenarioId;
  mode: DispatchMode;
  overrides: Overrides;
  onStreamDispatch: () => void;
  busy: boolean;
}

const QUICK_QUESTIONS = [
  'Why were kits deferred?',
  'Why did the drone abort or hold?',
  'Which roads are flooded?',
];

/** Interactive Commander Q&A and live SSE stream trigger. */
export function CommanderQa({
  scenarioId,
  mode,
  overrides,
  onStreamDispatch,
  busy,
}: CommanderQaProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState<AskResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const res = await postAsk({ question: trimmed, scenarioId, mode, overrides });
      setReply(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Q&A failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section aria-labelledby="commander-heading" className="trace-panel no-print">
      <div className="panel-head flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="eyebrow">Commander</p>
          <h2 id="commander-heading">Swarm Q&amp;A &amp; live stream</h2>
        </div>
        <button type="button" className="btn text-xs" disabled={busy} onClick={onStreamDispatch}>
          Stream live run
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            className="pill tone-accent cursor-pointer"
            disabled={loading}
            onClick={() => {
              setQuestion(q);
              void ask(q);
            }}
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
        className="mt-3 flex gap-2"
      >
        <label htmlFor="commander-input" className="sr-only">
          Ask the swarm commander
        </label>
        <input
          id="commander-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask why a kit was deferred or how wind affects ETA…"
          className="flex-1 rounded border px-3 py-1.5 text-sm"
        />
        <button
          type="submit"
          className="btn btn-accent text-xs"
          disabled={loading || !question.trim()}
        >
          {loading ? 'Asking…' : 'Ask'}
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {error}
        </p>
      )}
      {reply && (
        <div className="mt-3 rounded border p-3 text-sm">
          <p>{reply.answer}</p>
          <p className="muted mt-1 text-xs">Mode: {reply.mode}</p>
        </div>
      )}
    </section>
  );
}
