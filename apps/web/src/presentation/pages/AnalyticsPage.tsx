import type { MissionManifest, Overrides, Scenario } from '@lumenair/core/types';
import { AnalyticsPanel } from '../components/AnalyticsPanel';
import { MissionDesigner } from '../components/MissionDesigner';

interface AnalyticsPageProps {
  scenario: Scenario;
  overrides: Overrides;
  blocked: ReadonlySet<string>;
  manifest: MissionManifest | null;
  previous: MissionManifest | null;
  manifestScenario: Scenario | null;
  onUpdateOverrides: (patch: Partial<Overrides>) => void;
}

/** Designer & Analytics page: storm/fleet designer and sensitivity/relay charts. */
export function AnalyticsPage({
  scenario,
  overrides,
  blocked,
  manifest,
  previous,
  manifestScenario,
  onUpdateOverrides,
}: AnalyticsPageProps) {
  return (
    <>
      <section aria-labelledby="designer-heading" className="dispatch-band no-print">
        <div className="band-copy">
          <p className="eyebrow">Simulation</p>
          <h2 id="designer-heading">Mission designer &amp; storm progression</h2>
        </div>
        <MissionDesigner
          scenario={scenario}
          overrides={overrides}
          blocked={blocked}
          onUpdate={onUpdateOverrides}
        />
      </section>

      {manifest && manifestScenario ? (
        <AnalyticsPanel manifest={manifest} previous={previous} scenario={manifestScenario} />
      ) : (
        <section className="manifest-panel">
          <p className="empty-state">
            Dispatch a mission to view sensitivity &amp; relay analytics.
          </p>
        </section>
      )}
    </>
  );
}
