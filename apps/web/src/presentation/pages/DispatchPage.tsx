import { useMemo } from 'react';
import type { AgentTraceStep, MissionManifest, ScenarioId } from '@lumenair/core/types';
import { ScenarioControls, type DispatchMode } from '../components/ScenarioControls';
import type { MissionPlan } from '../hooks/useMissionPlan';
import type { PageId } from '../hooks/usePageRoute';
import type { useMissionView } from '../hooks/useMissionView';

interface DispatchPageProps {
  mission: MissionPlan;
  view: ReturnType<typeof useMissionView>;
  manifest: MissionManifest | null;
  trace: readonly AgentTraceStep[];
  error: string | null;
  note: string;
  mode: DispatchMode;
  liveAvailable: boolean;
  onNoteChange: (note: string) => void;
  onModeChange: (mode: DispatchMode) => void;
  onScenarioChange: (id: ScenarioId) => void;
  onNavigate: (page: PageId) => void;
}

interface QuickAction {
  id: PageId;
  tag: string;
  title: string;
  desc: string;
  stat: string;
}

/** Command Home: telemetry overview, quick-action launcher to every module, and crisis dispatch board. */
export function DispatchPage({
  mission,
  view,
  manifest,
  trace,
  error,
  note,
  mode,
  liveAvailable,
  onNoteChange,
  onModeChange,
  onScenarioChange,
  onNavigate,
}: DispatchPageProps) {
  const quickActions = useMemo<readonly QuickAction[]>(() => {
    const loadedCount = manifest?.allocation?.selected.length ?? 0;
    const totalWeight = manifest?.allocation?.totalWeightKg ?? 0;
    return [
      {
        id: 'map',
        tag: 'Spatial',
        title: 'Tactical Map',
        desc: 'OpenStreetMap terrain, flood zones, live routes & playback.',
        stat: `${mission.scenario.nodes.length} nodes`,
      },
      {
        id: 'roads',
        tag: 'Network',
        title: 'Road Network',
        desc: 'Toggle road blockages and adjust wind speed ceilings.',
        stat: `${mission.blocked.size} closed · ${mission.windKmh} km/h`,
      },
      {
        id: 'swarm',
        tag: 'Agents',
        title: 'Agent Pipeline',
        desc: 'Inspect the 4-agent deterministic execution trace.',
        stat: `${trace.length} steps`,
      },
      {
        id: 'qa',
        tag: 'Briefing',
        title: 'Commander Q&A',
        desc: 'Ask tactical questions or stream live agent dispatch.',
        stat: mode === 'live' ? 'Live AI' : 'Demo mode',
      },
      {
        id: 'simulator',
        tag: 'What-If',
        title: 'Storm Simulator',
        desc: 'Model storm progression, fleet capacity & kit overrides.',
        stat: mission.overrides.stormProfile ?? 'rising',
      },
      {
        id: 'analytics',
        tag: 'Metrics',
        title: 'Relay Analytics',
        desc: 'Review wind sensitivity sweeps and payload Pareto curves.',
        stat: manifest ? manifest.missionId : 'Pending',
      },
      {
        id: 'manifest',
        tag: 'Handover',
        title: 'Cargo & Kits',
        desc: 'View loaded medical kits, ETAs, and export JSON/Markdown.',
        stat: manifest ? `${loadedCount} kits · ${totalWeight} kg` : 'Awaiting plan',
      },
    ];
  }, [
    mission.scenario,
    mission.blocked.size,
    mission.windKmh,
    mission.overrides.stormProfile,
    trace.length,
    mode,
    manifest,
  ]);

  return (
    <div className="landing-page">
      <section aria-labelledby="hero-heading" className="hero-card">
        <div className="hero-top">
          <div className="hero-copy">
            <span className="hero-pill">{mission.scenario.title}</span>
            <h2 id="hero-heading" className="hero-title">
              Command Home
            </h2>
            <p className="hero-subtitle">{mission.scenario.summary}</p>
          </div>
          <div className="hero-actions">
            <button
              type="button"
              className="btn btn-accent"
              disabled={view.busy}
              onClick={mission.redispatch}
            >
              {view.busy ? 'Dispatching…' : 'Re-dispatch Swarm'}
            </button>
            <button type="button" className="btn" onClick={() => onNavigate('map')}>
              Tactical Map
            </button>
            <button type="button" className="btn" onClick={() => onNavigate('manifest')}>
              Cargo &amp; Kits
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}

        <dl className="readouts">
          {view.readouts.map((r) => (
            <div key={r.label} className="readout">
              <dt className="readout-label">{r.label}</dt>
              <dd className="readout-value">{r.value}</dd>
            </div>
          ))}
        </dl>

        {manifest && <p className="briefing">{manifest.briefing}</p>}
      </section>

      <section aria-labelledby="actions-heading">
        <div className="section-head">
          <p className="eyebrow">Workspace</p>
          <h2 id="actions-heading">Quick Actions</h2>
        </div>
        <div className="quick-actions-grid">
          {quickActions.map((action) => (
            <button
              key={action.id}
              type="button"
              className="quick-action-card"
              onClick={() => onNavigate(action.id)}
            >
              <div className="qa-card-top">
                <span className="qa-tag">{action.tag}</span>
                <span className="qa-stat">{action.stat}</span>
              </div>
              <strong className="qa-title">{action.title}</strong>
              <span className="qa-desc">{action.desc}</span>
              <span className="qa-link" aria-hidden="true">
                Open →
              </span>
            </button>
          ))}
        </div>
      </section>

      <section
        id="mission-board"
        aria-labelledby="controls-heading"
        className="panel-card dispatch-band no-print"
      >
        <div className="band-copy">
          <p className="eyebrow">Dispatch</p>
          <h2 id="controls-heading">Scenario &amp; Execution Mode</h2>
        </div>
        <ScenarioControls
          scenarioId={mission.scenarioId}
          note={note}
          mode={mode}
          liveAvailable={liveAvailable}
          busy={view.busy}
          onScenarioChange={onScenarioChange}
          onNoteChange={onNoteChange}
          onModeChange={onModeChange}
          onDispatch={mission.redispatch}
        />
      </section>
    </div>
  );
}
