import { memo, type FormEvent } from 'react';
import { MAX_NOTE_LENGTH } from '@lumenair/core/constants';
import { SCENARIOS } from '@lumenair/core/scenarios';
import type { ScenarioId } from '@lumenair/core/types';

export type DispatchMode = 'demo' | 'live';

interface ScenarioControlsProps {
  scenarioId: ScenarioId;
  note: string;
  mode: DispatchMode;
  liveAvailable: boolean;
  busy: boolean;
  onScenarioChange: (id: ScenarioId) => void;
  onNoteChange: (note: string) => void;
  onModeChange: (mode: DispatchMode) => void;
  onDispatch: () => void;
}

const MODE_LABEL: Record<DispatchMode, string> = {
  demo: 'Demo (deterministic)',
  live: 'Live AI (Gemini)',
};

/** Scenario presets, operator crisis note and Demo / Live AI toggle. */
export const ScenarioControls = memo(function ScenarioControls(props: ScenarioControlsProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    props.onDispatch();
  };
  return (
    <form onSubmit={submit} className="dispatch-form" aria-label="Mission dispatch">
      <fieldset>
        <legend className="field-label">Crisis scenario</legend>
        <div className="scenario-board">
          {SCENARIOS.map((s) => (
            <label key={s.id} className="choice">
              <input
                type="radio"
                name="scenario"
                value={s.id}
                className="sr-only-input"
                checked={props.scenarioId === s.id}
                onChange={() => props.onScenarioChange(s.id)}
              />
              <span className="choice-mark" aria-hidden="true" />
              <span>
                <span className="block font-semibold leading-snug">{s.title}</span>
                <span className="muted mt-0.5 block text-[0.83rem] leading-snug">{s.summary}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="dispatch-row">
        <div>
          <label htmlFor="operator-note" className="field-label">
            Operator crisis note
          </label>
          <textarea
            id="operator-note"
            className="field"
            rows={3}
            maxLength={MAX_NOTE_LENGTH}
            value={props.note}
            placeholder="e.g. Bridge at Ford Bend reported unstable"
            aria-describedby="note-help"
            onChange={(e) => props.onNoteChange(e.target.value)}
          />
          <p id="note-help" className="muted mt-1.5 text-xs leading-relaxed">
            Passed to the agents as context only; it never changes routes or payloads.{' '}
            <span className="whitespace-nowrap">
              {props.note.length}/{MAX_NOTE_LENGTH} characters.
            </span>
          </p>
        </div>

        <fieldset>
          <legend className="field-label">Execution mode</legend>
          <div className="segmented">
            {(['demo', 'live'] as const).map((m) => (
              <label key={m} className="segment">
                <input
                  type="radio"
                  name="mode"
                  value={m}
                  className="sr-only-input"
                  checked={props.mode === m}
                  onChange={() => props.onModeChange(m)}
                />
                {MODE_LABEL[m]}
              </label>
            ))}
          </div>
          {!props.liveAvailable && (
            <p className="muted mt-1.5 text-xs leading-relaxed">
              No server API key configured: Live AI runs in Demo Mode.
            </p>
          )}
        </fieldset>

        <button type="submit" className="btn btn-primary" disabled={props.busy}>
          {props.busy ? 'Dispatching swarm…' : 'Dispatch swarm'}
        </button>
      </div>
    </form>
  );
});
