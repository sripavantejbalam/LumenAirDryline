import type { MissionManifest } from '@lumenair/core/types';
import { MapSection } from '../components/MapSection';
import type { MissionPlan } from '../hooks/useMissionPlan';
import type { useMissionView } from '../hooks/useMissionView';

interface MapPageProps {
  mission: MissionPlan;
  view: ReturnType<typeof useMissionView>;
  manifest: MissionManifest | null;
  error: string | null;
}

/** Dedicated Live Map page: OpenStreetMap tactical view, what-if road/wind controls, and playback. */
export function MapPage({ mission, view, manifest, error }: MapPageProps) {
  return (
    <MapSection
      scenario={mission.scenario}
      manifest={manifest}
      previous={view.previous}
      error={error}
      statusText={view.statusText}
      busy={view.busy}
      blocked={mission.blocked}
      windKmh={mission.windKmh}
      readouts={view.readouts}
      diffSummary={view.diffSummary}
      timeline={view.timeline}
      playback={view.playback}
      nameOf={view.nameOf}
      onToggleEdge={mission.toggleEdge}
      onWindChange={mission.changeWind}
      onReset={mission.resetPlan}
    />
  );
}
