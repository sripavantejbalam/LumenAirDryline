import { memo } from 'react';
import type { AgentTraceStep } from '../../shared/types';

interface SwarmTraceProps {
  trace: readonly AgentTraceStep[];
}

const MODE_LABEL: Record<AgentTraceStep['mode'], string> = {
  gemini: 'Gemini',
  fallback: 'Fallback',
  demo: 'Demo',
  cached: 'Cached',
};

/** Ordered execution trace of the four swarm agents, drawn as a timeline. */
export const SwarmTrace = memo(function SwarmTrace({ trace }: SwarmTraceProps) {
  if (trace.length === 0) {
    return <p className="muted text-sm">Dispatch a mission to see each agent's reasoning here.</p>;
  }
  return (
    <ol className="timeline">
      {trace.map((step, i) => (
        <li key={step.agent} className="timeline-step">
          <span className={`timeline-node tone-${step.status}`} aria-hidden="true">
            {i + 1}
          </span>
          <div className="min-w-0 pt-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-bold">
                <span className="sr-only">{i + 1}. </span>
                {step.agent}
              </span>
              <span className={`pill tone-${step.status}`}>{step.status}</span>
              <span className="pill tone-accent">{MODE_LABEL[step.mode]}</span>
            </div>
            <p className="mt-1 text-[0.92rem] leading-relaxed">{step.summary}</p>
            {step.note && (
              <p className="serif-voice muted mt-1 text-[0.92rem] italic">“{step.note}”</p>
            )}
            <p className="muted mt-1.5 text-xs">
              <code>{step.tool}</code>
              <span aria-hidden="true"> </span>
              <span className="ml-2">{step.durationMs} ms</span>
              <span className="ml-2">
                {step.tokens.input} in / {step.tokens.output} out tokens
              </span>
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
});
