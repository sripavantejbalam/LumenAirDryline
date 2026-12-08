import type { MissionManifest } from '@lumenair/core/types';
import type { Playback } from '../hooks/usePlayback';
import { batteryAt, phaseAt, type Timeline } from '../../application/playback';

interface MissionPlaybackProps {
  manifest: MissionManifest;
  timeline: Timeline | null;
  playback: Playback;
  nameOf: (id: string) => string;
}

const fmt = (min: number) => `${Math.round(min * 10) / 10} min`;

function shownMinute(t: number | null): number {
  if (t === null) return 0;
  return t;
}

function phaseLabel(
  t: number | null,
  timeline: Timeline,
  shown: number,
  nameOf: (id: string) => string,
): string {
  if (t === null) return 'Press play to watch the mission unfold.';
  return phaseAt(timeline, shown, nameOf);
}

function HoldNotice() {
  return (
    <div className="playback rule-top mt-5">
      <p className="muted text-sm">
        Nothing to play back: this mission is on hold because no safe delivery exists.
      </p>
    </div>
  );
}

/** Time scrubber that replays the mission: truck to the handoff, then the drone sortie. */
export function MissionPlayback({ manifest, timeline, playback, nameOf }: MissionPlaybackProps) {
  if (!timeline) return <HoldNotice />;
  const { t, playing } = playback;
  const shown = shownMinute(t);
  const phase = phaseLabel(t, timeline, shown, nameOf);
  const battery = batteryAt(manifest, timeline, shown);
  const truckEnd = (timeline.truck.end / timeline.total) * 100;
  const droneStart = timeline.drone ? (timeline.drone.start / timeline.total) * 100 : 100;

  return (
    <div className="playback rule-top mt-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          className="btn play-btn"
          onClick={playing ? playback.pause : playback.play}
        >
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
            {playing ? (
              <path d="M2 1h3v10H2zM7 1h3v10H7z" fill="currentColor" />
            ) : (
              <path d="M2 1l9 5-9 5z" fill="currentColor" />
            )}
          </svg>
          {playing ? 'Pause' : 'Play mission'}
        </button>
        <p
          className="order-last min-w-0 basis-full text-sm font-semibold sm:order-none sm:flex-1 sm:basis-0"
          aria-live="polite"
        >
          {phase}
        </p>
        <p className="muted text-sm">
          <span className="font-bold" style={{ color: 'var(--ink)' }}>
            {fmt(shown)}
          </span>{' '}
          of {fmt(timeline.total)}
          {battery !== null && t !== null && (
            <span className="ml-3">
              Drone battery{' '}
              <span className="font-bold" style={{ color: 'var(--ink)' }}>
                {battery}%
              </span>
            </span>
          )}
        </p>
        {t !== null && (
          <button type="button" className="btn" onClick={playback.stop}>
            Show full plan
          </button>
        )}
      </div>
      <div className="scrubber mt-3">
        <div className="scrubber-track" aria-hidden="true">
          <span className="seg-truck" style={{ width: `${truckEnd}%` }} />
          {timeline.drone && (
            <>
              <span
                className="seg-prep"
                style={{ left: `${truckEnd}%`, width: `${droneStart - truckEnd}%` }}
              />
              <span
                className="seg-drone"
                style={{ left: `${droneStart}%`, width: `${100 - droneStart}%` }}
              />
            </>
          )}
        </div>
        <input
          type="range"
          className="scrubber-input"
          aria-label="Mission time"
          aria-valuetext={`${fmt(shown)} of ${fmt(timeline.total)}. ${phase}`}
          min={0}
          max={timeline.total}
          step={0.1}
          value={shown}
          onChange={(e) => playback.seek(Number(e.target.value))}
        />
      </div>
      <div className="muted mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-xs">
        <span>
          <span className="key key-truck" aria-hidden="true" /> Truck driving,{' '}
          {fmt(timeline.truck.end)}
        </span>
        {timeline.drone && (
          <>
            <span>
              <span className="key key-prep" aria-hidden="true" /> Drone loading,{' '}
              {fmt(timeline.drone.start - timeline.truck.end)}
            </span>
            <span>
              <span className="key key-drone" aria-hidden="true" /> Drone flight,{' '}
              {fmt(timeline.drone.end - timeline.drone.start)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
