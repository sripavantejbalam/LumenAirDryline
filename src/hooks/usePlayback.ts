import { useEffect, useState } from 'react';

/** Real-time length of a full playback, whatever the mission's length. */
const PLAYBACK_MS = 9000;
const TICK_MS = 50;

interface PlaybackState {
  missionId: string | null;
  t: number | null;
  playing: boolean;
}

export interface Playback {
  /** Mission minute being shown, or null when the static plan is shown. */
  t: number | null;
  playing: boolean;
  play: () => void;
  pause: () => void;
  seek: (t: number) => void;
  stop: () => void;
}

/**
 * Mission playback clock. State is tied to a mission id, so a new mission resets the clock
 * without an effect.
 */
export function usePlayback(missionId: string | null, total: number): Playback {
  const [state, setState] = useState<PlaybackState>({ missionId, t: null, playing: false });
  const current: PlaybackState =
    state.missionId === missionId ? state : { missionId, t: null, playing: false };

  useEffect(() => {
    if (!current.playing) return;
    const step = (total * TICK_MS) / PLAYBACK_MS;
    const id = window.setInterval(() => {
      setState((s) => {
        const next = (s.t ?? 0) + step;
        return next >= total ? { ...s, t: total, playing: false } : { ...s, t: next };
      });
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [current.playing, total]);

  return {
    t: current.t,
    playing: current.playing,
    play: () =>
      setState({
        missionId,
        t: current.t === null || current.t >= total ? 0 : current.t,
        playing: true,
      }),
    pause: () => setState({ ...current, playing: false }),
    seek: (t) => setState({ missionId, t, playing: false }),
    stop: () => setState({ missionId, t: null, playing: false }),
  };
}
