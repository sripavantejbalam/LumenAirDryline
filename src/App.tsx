import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { LAUNCH_PREP_MIN } from '../shared/core/rendezvous';
import { getScenario } from '../shared/scenarios';
import type { MissionManifest, Overrides, ScenarioId } from '../shared/types';
import { AppHeader } from './components/AppHeader';
import { ManifestPanel } from './components/ManifestPanel';
import { MapControls } from './components/MapControls';
import { MissionPlayback } from './components/MissionPlayback';
import { OpsMap } from './components/OpsMap';
import { ScenarioControls, type DispatchMode } from './components/ScenarioControls';
import { SwarmTrace } from './components/SwarmTrace';
import { useDispatch } from './hooks/useDispatch';
import { useHealth } from './hooks/useHealth';
import { usePlayback } from './hooks/usePlayback';
import { usePreviousPlan } from './hooks/usePreviousPlan';
import { useTheme } from './hooks/useTheme';
import { chartGeometry } from './lib/chartGeometry';
import { diffPlans } from './lib/planDiff';
import { buildTimeline } from './lib/playback';

interface Readout {
  label: string;
  value: string;
  unit?: string;
  /** Change from the previous plan, shown beside the value. */
  delta?: { text: string; tone: 'ok' | 'error' | 'accent' };
}

interface Plan {
  scenarioId: ScenarioId;
  overrides: Overrides;
}

const freshPlan = (scenarioId: ScenarioId): Plan => ({
  scenarioId,
  overrides: { blockedEdgeIds: [] },
});

const withEdgeToggled = (plan: Plan, edgeId: string): Plan => {
  const ids = plan.overrides.blockedEdgeIds;
  const blockedEdgeIds = ids.includes(edgeId)
    ? ids.filter((id) => id !== edgeId)
    : [...ids, edgeId];
  return { ...plan, overrides: { ...plan.overrides, blockedEdgeIds } };
};

function signedDelta(delta: number, upTone: 'ok' | 'error'): Readout['delta'] {
  if (delta === 0) return undefined;
  const downTone = upTone === 'ok' ? 'error' : 'ok';
  return {
    text: `${delta > 0 ? '+' : '−'}${Math.abs(delta)}`,
    tone: delta > 0 ? upTone : downTone,
  };
}

function statusLine(status: string, manifest: MissionManifest | null): string {
  if (status === 'loading') return 'Swarm dispatching…';
  if (status !== 'success' || !manifest) return '';
  return `Mission ${manifest.missionId} ready: ${manifest.deliveryMode}, ETA ${manifest.totalEtaMin ?? 'n/a'} minutes (${manifest.mode} mode).`;
}

/** MedAir & RoadSync command center. */
export function App() {
  const { theme, toggle } = useTheme();
  const health = useHealth();
  const { status, manifest, error, dispatch } = useDispatch();
  const [plan, setPlan] = useState<Plan>(() => freshPlan('monsoon-surge'));
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<DispatchMode>('demo');

  const scenario = getScenario(plan.scenarioId);
  const blocked = useMemo(
    () => new Set(plan.overrides.blockedEdgeIds),
    [plan.overrides.blockedEdgeIds],
  );
  const windKmh = plan.overrides.windKmh ?? scenario.wind.speedKmh;

  // Every plan change (scenario, what-if edit or an explicit re-dispatch) sends one request with
  // the latest note and mode. Handlers below only update the plan, so they stay referentially
  // stable and the memoised map layers and panels skip re-rendering while the operator types.
  const dispatchPlan = useEffectEvent((next: Plan) => {
    void dispatch({ scenarioId: next.scenarioId, note, mode, overrides: next.overrides });
  });
  useEffect(() => dispatchPlan(plan), [plan]);

  const toggleEdge = useCallback(
    (edgeId: string) => setPlan((p) => withEdgeToggled(p, edgeId)),
    [],
  );
  const changeWind = useCallback(
    (w: number) => setPlan((p) => ({ ...p, overrides: { ...p.overrides, windKmh: w } })),
    [],
  );
  const resetPlan = useCallback(() => setPlan((p) => freshPlan(p.scenarioId)), []);
  const changeScenario = useCallback((id: ScenarioId) => setPlan(freshPlan(id)), []);
  const redispatch = useCallback(() => setPlan((p) => ({ ...p })), []);

  const nodeNames = useMemo(() => new Map(scenario.nodes.map((n) => [n.id, n.name])), [scenario]);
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
  const manifestScenario = manifest ? getScenario(manifest.scenarioId) : null;

  const readouts = useMemo<Readout[]>(() => {
    const eta = manifest?.totalEtaMin;
    return [
      {
        label: 'Total ETA',
        value: eta == null ? '—' : String(eta),
        unit: eta == null ? undefined : 'min',
        delta: signedDelta(diff?.etaDelta ?? 0, 'error'),
      },
      {
        label: 'Delivery',
        value: manifest?.deliveryMode ?? '—',
        delta: diff?.previousMode
          ? { text: `was ${diff.previousMode}`, tone: 'accent' }
          : undefined,
      },
      {
        label: 'Handoff at',
        value: manifest?.rendezvousNodeId ? nameOf(manifest.rendezvousNodeId) : '—',
        delta: diff?.previousHandoffId
          ? { text: `was ${nameOf(diff.previousHandoffId)}`, tone: 'accent' }
          : undefined,
      },
      {
        label: 'Payload',
        value: manifest ? String(manifest.allocation.totalWeightKg) : '—',
        unit: manifest ? `/ ${manifest.allocation.capacityKg} kg` : undefined,
        delta: signedDelta(diff?.payloadDeltaKg ?? 0, 'ok'),
      },
    ];
  }, [manifest, diff, nameOf]);
  const statusText = statusLine(status, manifest);
  const busy = status === 'loading';

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <AppHeader theme={theme} onToggleTheme={toggle} health={health} />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto grid max-w-[90rem] grid-cols-[minmax(0,1fr)] gap-5 px-3 py-4 sm:px-5 sm:py-5 lg:grid-cols-[21rem_minmax(0,1fr)]"
      >
        <section aria-labelledby="controls-heading" className="rail no-print">
          <h2 id="controls-heading" className="section-title mb-4">
            Mission control
          </h2>
          <ScenarioControls
            scenarioId={plan.scenarioId}
            note={note}
            mode={mode}
            liveAvailable={health?.mode === 'live'}
            busy={busy}
            onScenarioChange={changeScenario}
            onNoteChange={setNote}
            onModeChange={setMode}
            onDispatch={redispatch}
          />
        </section>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-5">
          <section aria-labelledby="map-heading" aria-busy={busy} className="sheet">
            <div className="title-block mb-4">
              <div className="min-w-0">
                <h2 id="map-heading" className="section-title muted">
                  Regional operations map
                </h2>
                <p className="chart-title mt-1">{scenario.title}</p>
                <p role="status" aria-live="polite" className="muted mt-1.5 min-h-5 text-sm">
                  {statusText}
                </p>
              </div>
              <div className="readouts" aria-hidden={!manifest}>
                {readouts.map((r) => (
                  <div key={r.label} className="readout">
                    <span className="readout-label">{r.label}</span>
                    <span className="readout-value">
                      {r.value}
                      {r.unit && <small>{r.unit}</small>}
                    </span>
                    {r.delta && (
                      <span className={`readout-delta tone-${r.delta.tone}`}>{r.delta.text}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
            {diff && (
              <p className="plan-diff mb-4 text-sm" aria-live="polite">
                {diff.summary}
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
              onToggleEdge={toggleEdge}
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
              onToggleEdge={toggleEdge}
              onWindChange={changeWind}
              onReset={resetPlan}
            />
          </section>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] xl:items-start">
            <section aria-labelledby="trace-heading" className="sheet">
              <h2 id="trace-heading" className="section-title mb-4">
                Multi-agent swarm trace
              </h2>
              <SwarmTrace trace={manifest?.trace ?? []} />
            </section>
            <section id="mission-manifest" aria-labelledby="manifest-heading" className="sheet">
              <h2 id="manifest-heading" className="section-title mb-4">
                Mission manifest &amp; kit allocation
              </h2>
              {manifest && manifestScenario ? (
                <ManifestPanel manifest={manifest} scenario={manifestScenario} />
              ) : (
                <p className="muted text-sm">
                  {busy
                    ? 'Computing mission…'
                    : 'Choose a scenario and dispatch the swarm to build a manifest.'}
                </p>
              )}
            </section>
          </div>
        </div>
      </main>
      <footer className="muted mx-auto max-w-[90rem] px-5 pb-8 text-xs leading-relaxed">
        Routes, ETAs, battery and payload figures come from deterministic engines; Gemini only
        writes the briefing. The region is fictional, for demonstration.
      </footer>
    </>
  );
}
