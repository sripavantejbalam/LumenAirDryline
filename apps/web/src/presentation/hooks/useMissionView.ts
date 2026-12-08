import { useCallback, useMemo } from 'react';
import { LAUNCH_PREP_MIN } from '@lumenair/core/core/rendezvous';
import { getScenario } from '@lumenair/core/scenarios';
import type { MissionManifest, Scenario } from '@lumenair/core/types';
import { chartGeometry } from '../../application/chartGeometry';
import { diffPlans } from '../../application/planDiff';
import { buildTimeline } from '../../application/playback';
import { buildReadouts, statusLine } from '../../application/readouts';
import { usePlayback } from './usePlayback';
import { usePreviousPlan } from './usePreviousPlan';

/**
 * Derived mission view: names, plan diff, playback timeline and the four headline readouts.
 * Kept out of the page component so a dispatch tick does not rebuild the control rail.
 */
export function useMissionView(
  scenario: Scenario,
  status: string,
  manifest: MissionManifest | null,
) {
  const nodeNames = useMemo(
    () => new Map(scenario.nodes.map((node) => [node.id, node.name])),
    [scenario],
  );
  const nameOf = useCallback((id: string) => nodeNames.get(id) ?? id, [nodeNames]);
  const previous = usePreviousPlan(manifest);
  const diff = useMemo(
    () => (manifest && previous ? diffPlans(manifest, previous, nameOf) : null),
    [manifest, previous, nameOf],
  );
  const geometry = useMemo(() => chartGeometry(scenario), [scenario]);
  const timeline = useMemo(
    () => (manifest ? buildTimeline(manifest, geometry.pt, LAUNCH_PREP_MIN) : null),
    [manifest, geometry],
  );
  const playback = usePlayback(manifest?.missionId ?? null, timeline?.total ?? 0);
  const readouts = useMemo(() => buildReadouts(manifest, diff, nameOf), [manifest, diff, nameOf]);

  return {
    nameOf,
    previous,
    timeline,
    playback,
    manifestScenario: manifest ? getScenario(manifest.scenarioId) : null,
    readouts,
    diffSummary: diff?.summary ?? null,
    statusText: statusLine(status, manifest),
    busy: status === 'loading',
  };
}
