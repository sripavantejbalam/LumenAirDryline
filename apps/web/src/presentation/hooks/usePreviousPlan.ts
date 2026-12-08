import { useState } from 'react';
import type { MissionManifest } from '@lumenair/core/types';

interface Seen {
  current: MissionManifest | null;
  previous: MissionManifest | null;
}

/**
 * Remembers the plan shown before the current one, for the same scenario only, so a what-if
 * re-plan can be compared with what it replaced. Switching scenario clears the comparison.
 */
export function usePreviousPlan(manifest: MissionManifest | null): MissionManifest | null {
  const [seen, setSeen] = useState<Seen>({ current: manifest, previous: null });
  if (manifest !== seen.current) {
    const prev = seen.current;
    const sameScenario =
      prev !== null && manifest !== null && prev.scenarioId === manifest.scenarioId;
    setSeen({ current: manifest, previous: sameScenario ? prev : null });
    return sameScenario ? prev : null;
  }
  return seen.previous;
}
