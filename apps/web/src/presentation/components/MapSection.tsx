import type { MissionManifest, Scenario } from '@lumenair/core/types';
import type { Playback } from '../hooks/usePlayback';
import type { Timeline } from '../../application/playback';
import type { Readout } from '../../application/readouts';
import { MapControls } from './MapControls';
import { MissionPlayback } from './MissionPlayback';
import { OpsMap } from './OpsMap';

interface MapSectionProps {
  scenario: Scenario;
  manifest: MissionManifest | null;
  previous: MissionManifest | null;
  error: string | null;
  statusText: string;
  busy: boolean;
  blocked: ReadonlySet<string>;
  windKmh: number;
  readouts: readonly Readout[];
  diffSummary: string | null;
  timeline: Timeline | null;
  playback: Playback;
  nameOf: (id: string) => string;
  onToggleEdge: (edgeId: string) => void;
  onWindChange: (windKmh: number) => void;
  onReset: () => void;
}

function ReadoutStrip({ readouts, hidden }: { readouts: readonly Readout[]; hidden: boolean }) {
  return (
    <div className="readouts" aria-hidden={hidden}>
      {readouts.map((readout) => (
        <div key={readout.label} className="readout">
          <span className="readout-label">{readout.label}</span>
          <span className="readout-value">
            {readout.value}
            {readout.unit && <small>{readout.unit}</small>}
          </span>
          {readout.delta && (
            <span className={`readout-delta tone-${readout.delta.tone}`}>{readout.delta.text}</span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Operations map, playback scrubber and what-if controls for the active scenario. */
export function MapSection({
  scenario,
  manifest,
  previous,
  error,
  statusText,
  busy,
  blocked,
  windKmh,
  readouts,
  diffSummary,
  timeline,
  playback,
  nameOf,
  onToggleEdge,
  onWindChange,
  onReset,
}: MapSectionProps) {
  return (
    <section aria-label="Regional operations map" aria-busy={busy} className="stage">
      <div className="stage-head">
        <div className="min-w-0">
          <p className="eyebrow">Live field</p>
          <h2 className="stage-title">{scenario.title}</h2>
          <p role="status" aria-live="polite" className="status-line">
            {statusText}
          </p>
        </div>
        <ReadoutStrip readouts={readouts} hidden={!manifest} />
      </div>
      {diffSummary && (
        <p className="plan-diff mb-4 text-sm" aria-live="polite">
          {diffSummary}
        </p>
      )}
      {error && (
        <div role="alert" className="panel tone-error mb-4 font-semibold">
          Dispatch failed: {error}
        </div>
      )}
      <OpsMap
        scenario={scenario}
        manifest={manifest}
        blocked={blocked}
        windKmh={windKmh}
        busy={busy}
        previous={previous}
        playT={playback.t}
        timeline={timeline}
        onToggleEdge={onToggleEdge}
      />
      {manifest && (
        <MissionPlayback
          manifest={manifest}
          timeline={timeline}
          playback={playback}
          nameOf={nameOf}
        />
      )}
      <MapControls
        scenario={scenario}
        blocked={blocked}
        windKmh={windKmh}
        onToggleEdge={onToggleEdge}
        onWindChange={onWindChange}
        onReset={onReset}
      />
    </section>
  );
}
