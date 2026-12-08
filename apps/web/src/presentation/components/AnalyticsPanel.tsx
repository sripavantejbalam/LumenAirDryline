import { memo, useMemo } from 'react';
import { computePayloadPareto, computeWindSweep } from '@lumenair/core/core/analytics';
import type { MissionManifest, Scenario } from '@lumenair/core/types';

interface AnalyticsPanelProps {
  manifest: MissionManifest;
  previous: MissionManifest | null;
  scenario: Scenario;
}

function WindSweepChart({ scenario, manifest }: { scenario: Scenario; manifest: MissionManifest }) {
  const launch = scenario.nodes.find((n) => n.id === manifest.rendezvousNodeId)?.position;
  const stops = useMemo(
    () =>
      manifest.drone.stops
        .map((id) => scenario.nodes.find((n) => n.id === id)?.position)
        .filter((p): p is NonNullable<typeof p> => Boolean(p)),
    [manifest.drone.stops, scenario.nodes],
  );

  const points = useMemo(() => {
    if (!launch || stops.length === 0) return [];
    return computeWindSweep(
      launch,
      stops,
      scenario.drone,
      scenario.wind,
      manifest.allocation.totalWeightKg,
    );
  }, [launch, stops, scenario.drone, scenario.wind, manifest.allocation.totalWeightKg]);

  if (points.length === 0) {
    return (
      <p className="muted text-xs">Wind envelope available when hybrid drone leg is active.</p>
    );
  }

  const w = 320;
  const h = 110;
  const pad = 20;
  const maxX = 80;
  const toX = (wind: number) => pad + (wind / maxX) * (w - pad * 2);
  const toY = (pct: number) => h - pad - (Math.max(0, Math.min(100, pct)) / 100) * (h - pad * 2);
  const pathD = points
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${toX(pt.windKmh).toFixed(1)} ${toY(pt.batteryRemainingPct).toFixed(1)}`,
    )
    .join(' ');
  const ceilX = toX(Math.min(maxX, scenario.drone.maxWindKmh));

  return (
    <div>
      <h3 className="text-sm font-semibold">Wind vs. battery reserve (%)</h3>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-2 w-full max-w-sm" role="img">
        <title>Wind speed sensitivity curve</title>
        <desc>
          Battery remaining percentage across 0 to 80 km/h wind speeds. Drone ceiling is{' '}
          {scenario.drone.maxWindKmh} km/h.
        </desc>
        <line
          x1={pad}
          y1={toY(scenario.drone.reservePct)}
          x2={w - pad}
          y2={toY(scenario.drone.reservePct)}
          stroke="var(--warn)"
          strokeDasharray="3 3"
        />
        <line
          x1={ceilX}
          y1={pad}
          x2={ceilX}
          y2={h - pad}
          stroke="var(--danger)"
          strokeDasharray="4 2"
        />
        <path d={pathD} fill="none" stroke="var(--accent)" strokeWidth={2.2} />
      </svg>
      <p className="muted text-xs">
        Ceiling: {scenario.drone.maxWindKmh} km/h · Reserve floor: {scenario.drone.reservePct}%
      </p>
    </div>
  );
}

function ParetoChart({ scenario }: { scenario: Scenario }) {
  const points = useMemo(
    () => computePayloadPareto(scenario.kits, scenario.drone.maxPayloadKg + 5),
    [scenario.kits, scenario.drone.maxPayloadKg],
  );
  const maxUrg = Math.max(1, ...points.map((p) => p.totalUrgency));
  const maxCap = Math.max(1, points.at(-1)?.capacityKg ?? 10);
  const w = 320;
  const h = 110;
  const pad = 20;
  const toX = (cap: number) => pad + (cap / maxCap) * (w - pad * 2);
  const toY = (urg: number) => h - pad - (urg / maxUrg) * (h - pad * 2);
  const pathD = points
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${toX(pt.capacityKg).toFixed(1)} ${toY(pt.totalUrgency).toFixed(1)}`,
    )
    .join(' ');

  return (
    <div>
      <h3 className="text-sm font-semibold">Payload vs. clinical urgency Pareto</h3>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-2 w-full max-w-sm" role="img">
        <title>Payload capacity Pareto frontier</title>
        <desc>Total clinical urgency delivered from 1 kg to {maxCap} kg payload capacity.</desc>
        <path d={pathD} fill="none" stroke="var(--ok)" strokeWidth={2.2} />
        <circle
          cx={toX(Math.min(maxCap, scenario.drone.maxPayloadKg))}
          cy={toY(
            points.find((p) => p.capacityKg >= Math.floor(scenario.drone.maxPayloadKg))
              ?.totalUrgency ?? 0,
          )}
          r={4}
          fill="var(--accent)"
        />
      </svg>
      <p className="muted text-xs">
        Current cap: {scenario.drone.maxPayloadKg} kg · Max achievable urgency: {maxUrg}
      </p>
    </div>
  );
}

/** Telemetry sensitivity charts, multi-sortie relay schedule, and A/B plan delta. */
export const AnalyticsPanel = memo(function AnalyticsPanel({
  manifest,
  previous,
  scenario,
}: AnalyticsPanelProps) {
  const etaDelta =
    previous && manifest.totalEtaMin !== null && previous.totalEtaMin !== null
      ? Math.round((manifest.totalEtaMin - previous.totalEtaMin) * 10) / 10
      : null;

  return (
    <section aria-labelledby="analytics-heading" className="manifest-panel">
      <div className="panel-head">
        <p className="eyebrow">Analytics</p>
        <h2 id="analytics-heading">Telemetry sensitivity &amp; relay schedule</h2>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <WindSweepChart scenario={scenario} manifest={manifest} />
        <ParetoChart scenario={scenario} />
      </div>

      {previous && (
        <div className="mt-4 rounded border p-3 text-xs">
          <strong>Plan A vs B comparison:</strong> {previous.deliveryMode} → {manifest.deliveryMode}
          {etaDelta !== null && ` · ETA Δ ${etaDelta >= 0 ? `+${etaDelta}` : etaDelta} min`} ·
          Urgency {previous.allocation.totalUrgency} → {manifest.allocation.totalUrgency}
        </div>
      )}

      {manifest.relay && manifest.relay.sorties.length > 0 && (
        <div className="mt-5 overflow-x-auto">
          <table className="data-table">
            <caption>
              Multi-sortie battery-swap relay ({manifest.relay.sorties.length} sorties · total{' '}
              {manifest.relay.totalRelayEtaMin} min)
            </caption>
            <thead>
              <tr>
                <th scope="col">Sortie</th>
                <th scope="col">Window (min)</th>
                <th scope="col">Kits</th>
                <th scope="col" className="num">
                  kg
                </th>
                <th scope="col" className="num">
                  Battery left
                </th>
              </tr>
            </thead>
            <tbody>
              {manifest.relay.sorties.map((s) => (
                <tr key={s.sortieNumber}>
                  <td>#{s.sortieNumber}</td>
                  <td>
                    T+{s.startMin}–{s.endMin}
                  </td>
                  <td>
                    <code>{s.selectedSkus.join(', ')}</code>
                  </td>
                  <td className="num">{s.weightKg}</td>
                  <td className="num">{s.batteryRemainingPct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
});
