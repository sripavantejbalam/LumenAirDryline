import { memo } from 'react';
import { nodeName } from '@lumenair/core/core/names';
import type { MedicalKit, MissionManifest, Scenario } from '@lumenair/core/types';
import { downloadText, manifestToMarkdown } from '../../application/exportManifest';

interface ManifestPanelProps {
  manifest: MissionManifest;
  scenario: Scenario;
}

function KitTable({
  caption,
  kits,
  nameOf,
}: {
  caption: string;
  kits: readonly MedicalKit[];
  nameOf: (id: string) => string;
}) {
  return (
    <div className="mt-5 overflow-x-auto">
      <table className="data-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">SKU</th>
            <th scope="col">Item</th>
            <th scope="col" className="num">
              kg
            </th>
            <th scope="col">Urgency</th>
            <th scope="col">Destination</th>
          </tr>
        </thead>
        <tbody>
          {kits.length === 0 ? (
            <tr>
              <td colSpan={5} className="muted">
                None
              </td>
            </tr>
          ) : (
            kits.map((k) => (
              <tr key={k.sku + k.destinationId}>
                <td>
                  <code>{k.sku}</code>
                </td>
                <td>{k.name}</td>
                <td className="num">{k.weightKg}</td>
                <td>
                  <span className="urgency">
                    <span>{k.clinicalUrgency}</span>
                    <span className="urgency-bar" aria-hidden="true">
                      <span style={{ width: `${k.clinicalUrgency}%` }} />
                    </span>
                  </span>
                </td>
                <td>{nameOf(k.destinationId)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function truckSummary(truck: MissionManifest['truck']): string {
  if (!truck) return 'not dispatched';
  const floodPct = Math.round(truck.floodRisk * 100);
  return `${truck.km} km · ${truck.etaMin} min · flood risk ${floodPct}%`;
}

function droneSummary(drone: MissionManifest['drone']): string {
  const reason = drone.reason ? ` (${drone.reason})` : '';
  if (drone.status !== 'ok') return `${drone.status}${reason}`;
  return `${drone.status}${reason} · ${drone.km} km · ${drone.flightMin} min`;
}

/** Battery within 10 points of the reserve floor is drawn as a warning. */
const BATTERY_WARN_MARGIN_PCT = 10;

function batteryColor(remainingPct: number, reservePct: number): string {
  return remainingPct - reservePct < BATTERY_WARN_MARGIN_PCT ? 'var(--warn)' : 'var(--ok)';
}

function Meter({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <span className="meter block" aria-hidden="true">
      <span style={{ width: `${pct}%`, background: color }} />
    </span>
  );
}

/** Mission manifest: telemetry, knapsack allocation, and JSON/Markdown export. */
export const ManifestPanel = memo(function ManifestPanel({
  manifest,
  scenario,
}: ManifestPanelProps) {
  const nameOf = (id: string) => nodeName(scenario.nodes, id);
  const { truck, drone, allocation } = manifest;
  const droneOk = drone.status === 'ok';
  const base = `${manifest.missionId}-${manifest.scenarioId}`;

  return (
    <div>
      <p className="print-only mb-3 text-sm">
        Mission {manifest.missionId}, {scenario.title}. Generated{' '}
        {new Date(manifest.generatedAt).toLocaleString()}.
      </p>
      <p className="briefing">{manifest.briefing}</p>

      <dl className="stat-grid mt-5">
        <dt>Truck</dt>
        <dd>
          {truckSummary(truck)}
          {truck && <Meter value={truck.floodRisk} max={1} color="var(--water-ink)" />}
        </dd>
        <dt>Drone</dt>
        <dd>{droneSummary(drone)}</dd>
        <dt>Handoff node</dt>
        <dd>{manifest.rendezvousNodeId ? nameOf(manifest.rendezvousNodeId) : '—'}</dd>
        <dt>Battery on return</dt>
        <dd>
          {droneOk
            ? `${drone.batteryRemainingPct}% (reserve floor ${scenario.drone.reservePct}%)`
            : '—'}
          {droneOk && (
            <Meter
              value={drone.batteryRemainingPct}
              max={100}
              color={batteryColor(drone.batteryRemainingPct, scenario.drone.reservePct)}
            />
          )}
        </dd>
        <dt>Payload</dt>
        <dd>
          {`${allocation.totalWeightKg} / ${allocation.capacityKg} kg · urgency ${allocation.totalUrgency}`}
          <Meter
            value={allocation.totalWeightKg}
            max={allocation.capacityKg}
            color="var(--amber)"
          />
        </dd>
      </dl>

      <KitTable
        caption="Loaded kits (0/1 knapsack, max clinical urgency)"
        kits={allocation.selected}
        nameOf={nameOf}
      />
      <KitTable caption="Deferred kits" kits={allocation.deferred} nameOf={nameOf} />

      <div className="no-print rule-top mt-6 flex flex-wrap items-center gap-2">
        <span className="muted mr-auto text-xs">
          Mission <code>{manifest.missionId}</code>
        </span>
        <button
          type="button"
          className="btn"
          onClick={() =>
            downloadText(`${base}.json`, JSON.stringify(manifest, null, 2), 'application/json')
          }
        >
          Export JSON
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            downloadText(`${base}.md`, manifestToMarkdown(manifest, scenario), 'text/markdown')
          }
        >
          Export Markdown
        </button>
        <button type="button" className="btn" onClick={() => window.print()}>
          Print handover
        </button>
      </div>
    </div>
  );
});
