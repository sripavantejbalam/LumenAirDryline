import { useState } from 'react';
import type { AgentTraceStep, MissionManifest } from '@lumenair/core/types';
import { AppHeader } from './components/AppHeader';
import { CommanderQa } from './components/CommanderQa';
import { MapControls } from './components/MapControls';
import { MissionDesigner } from './components/MissionDesigner';
import { type DispatchMode } from './components/ScenarioControls';
import { useDispatch } from './hooks/useDispatch';
import { useHealth } from './hooks/useHealth';
import { useMissionPlan, type MissionPlan } from './hooks/useMissionPlan';
import { useMissionView } from './hooks/useMissionView';
import { usePageRoute, type PageId } from './hooks/usePageRoute';
import { useTheme } from './hooks/useTheme';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DispatchPage } from './pages/DispatchPage';
import { ManifestPage } from './pages/ManifestPage';
import { MapPage } from './pages/MapPage';
import { SwarmPage } from './pages/SwarmPage';

interface PageViewProps {
  page: PageId;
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
  onNavigate: (page: PageId) => void;
  onStreamDispatch: () => void;
}

function PageView({
  page,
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
  onNavigate,
  onStreamDispatch,
}: PageViewProps) {
  switch (page) {
    case 'dispatch':
      return (
        <DispatchPage
          mission={mission}
          view={view}
          manifest={manifest}
          trace={trace}
          error={error}
          note={note}
          mode={mode}
          liveAvailable={liveAvailable}
          onNoteChange={onNoteChange}
          onModeChange={onModeChange}
          onScenarioChange={mission.changeScenario}
          onNavigate={onNavigate}
        />
      );
    case 'map':
      return <MapPage mission={mission} view={view} manifest={manifest} error={error} />;
    case 'roads':
      return (
        <section aria-labelledby="roads-heading" className="panel-card">
          <div className="panel-head">
            <p className="eyebrow">Infrastructure</p>
            <h2 id="roads-heading">Road Network &amp; Wind Ceiling</h2>
          </div>
          <MapControls
            scenario={mission.scenario}
            blocked={mission.blocked}
            windKmh={mission.windKmh}
            onToggleEdge={mission.toggleEdge}
            onWindChange={mission.changeWind}
            onReset={mission.resetPlan}
          />
        </section>
      );
    case 'swarm':
      return (
        <SwarmPage
          trace={trace}
          scenarioId={mission.scenarioId}
          mode={mode}
          overrides={mission.overrides}
          busy={view.busy}
          onStreamDispatch={onStreamDispatch}
        />
      );
    case 'qa':
      return (
        <CommanderQa
          scenarioId={mission.scenarioId}
          mode={mode}
          overrides={mission.overrides}
          busy={view.busy}
          onStreamDispatch={onStreamDispatch}
        />
      );
    case 'simulator':
      return (
        <section aria-labelledby="sim-heading" className="panel-card">
          <div className="panel-head">
            <p className="eyebrow">Simulation</p>
            <h2 id="sim-heading">Storm &amp; Fleet Simulator</h2>
          </div>
          <MissionDesigner
            scenario={mission.scenario}
            overrides={mission.overrides}
            blocked={mission.blocked}
            onUpdate={mission.updateOverrides}
          />
        </section>
      );
    case 'analytics':
      return (
        <AnalyticsPage
          scenario={mission.scenario}
          overrides={mission.overrides}
          blocked={mission.blocked}
          manifest={manifest}
          previous={view.previous}
          manifestScenario={view.manifestScenario}
          onUpdateOverrides={mission.updateOverrides}
        />
      );
    case 'manifest':
      return (
        <ManifestPage
          manifest={manifest}
          manifestScenario={view.manifestScenario}
          busy={view.busy}
        />
      );
  }
}

/** LumenAir & Dryline multi-page command center. */
export function App() {
  const { theme, toggle } = useTheme();
  const health = useHealth();
  const { page, navigate } = usePageRoute();
  const { status, manifest, error, streamingTrace, dispatch, dispatchStream } = useDispatch();
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<DispatchMode>('demo');
  const mission = useMissionPlan(note, mode, dispatch);
  const view = useMissionView(mission.scenario, status, manifest);
  const trace = streamingTrace.length > 0 ? streamingTrace : (manifest?.trace ?? []);
  const handleStreamDispatch = () =>
    void dispatchStream({
      scenarioId: mission.scenarioId,
      note,
      mode,
      overrides: mission.overrides,
    });

  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <AppHeader
        theme={theme}
        onToggleTheme={toggle}
        health={health}
        page={page}
        onNavigate={navigate}
      />
      <div className="workspace">
        <main id="main" tabIndex={-1} className="deck">
          <PageView
            page={page}
            mission={mission}
            view={view}
            manifest={manifest}
            trace={trace}
            error={error}
            note={note}
            mode={mode}
            liveAvailable={health?.mode === 'live'}
            onNoteChange={setNote}
            onModeChange={setMode}
            onNavigate={navigate}
            onStreamDispatch={handleStreamDispatch}
          />
        </main>
        <footer className="deck-foot">
          Routes, ETAs, battery and payload figures come from deterministic engines. Gemini only
          writes the briefing. The region is fictional, for demonstration.
        </footer>
      </div>
    </div>
  );
}
