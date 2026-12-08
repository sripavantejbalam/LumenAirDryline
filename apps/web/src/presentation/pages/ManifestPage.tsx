import type { MissionManifest, Scenario } from '@lumenair/core/types';
import { ManifestPanel } from '../components/ManifestPanel';

interface ManifestPageProps {
  manifest: MissionManifest | null;
  manifestScenario: Scenario | null;
  busy: boolean;
}

/** Manifest page: truck/drone telemetry, knapsack kit allocation, and JSON/Markdown export. */
export function ManifestPage({ manifest, manifestScenario, busy }: ManifestPageProps) {
  return (
    <section id="mission-manifest" aria-labelledby="manifest-heading" className="manifest-panel">
      <div className="panel-head">
        <p className="eyebrow">Handover</p>
        <h2 id="manifest-heading">Mission manifest &amp; kit allocation</h2>
      </div>
      {manifest && manifestScenario ? (
        <ManifestPanel manifest={manifest} scenario={manifestScenario} />
      ) : (
        <p className="empty-state">
          {busy
            ? 'Computing mission…'
            : 'Choose a scenario and dispatch the swarm to build a manifest.'}
        </p>
      )}
    </section>
  );
}
