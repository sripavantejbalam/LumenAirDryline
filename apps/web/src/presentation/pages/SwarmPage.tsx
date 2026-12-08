import type { AgentTraceStep, Overrides, ScenarioId } from '@lumenair/core/types';
import { CommanderQa } from '../components/CommanderQa';
import type { DispatchMode } from '../components/ScenarioControls';
import { SwarmTrace } from '../components/SwarmTrace';

interface SwarmPageProps {
  trace: readonly AgentTraceStep[];
  scenarioId: ScenarioId;
  mode: DispatchMode;
  overrides: Overrides;
  busy: boolean;
  onStreamDispatch: () => void;
}

/** Swarm page: four-agent execution trace and interactive Commander Q&A. */
export function SwarmPage({
  trace,
  scenarioId,
  mode,
  overrides,
  busy,
  onStreamDispatch,
}: SwarmPageProps) {
  return (
    <>
      <section aria-labelledby="trace-heading" className="trace-panel">
        <div className="panel-head">
          <p className="eyebrow">Four agents</p>
          <h2 id="trace-heading">Agent run</h2>
        </div>
        <SwarmTrace trace={trace} />
      </section>

      <CommanderQa
        scenarioId={scenarioId}
        mode={mode}
        overrides={overrides}
        busy={busy}
        onStreamDispatch={onStreamDispatch}
      />
    </>
  );
}
