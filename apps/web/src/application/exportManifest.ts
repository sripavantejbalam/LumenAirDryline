import { nodeNameOr } from '@lumenair/core/core/names';
import type { MissionManifest, Scenario } from '@lumenair/core/types';

const nameOf = (scenario: Scenario, id: string | null): string =>
  nodeNameOr(scenario.nodes, id, '—');

/** Renders a mission manifest as a human-readable Markdown handover document. */
export function manifestToMarkdown(m: MissionManifest, scenario: Scenario): string {
  const kitRows = (kits: MissionManifest['allocation']['selected']) =>
    kits.map(
      (k) =>
        `| ${k.sku} | ${k.name} | ${k.weightKg} | ${k.clinicalUrgency} | ${nameOf(scenario, k.destinationId)} |`,
    );
  const header = '| SKU | Item | kg | Urgency | Destination |\n|---|---|---|---|---|';
  return [
    `# Mission ${m.missionId} — ${scenario.title}`,
    '',
    `- Generated: ${m.generatedAt}`,
    `- Mode: ${m.mode} · Delivery: ${m.deliveryMode}`,
    `- Total ETA: ${m.totalEtaMin ?? 'n/a'} min`,
    `- Wind: ${m.conditions.windKmh} km/h from ${m.conditions.windFromDeg}°`,
    `- Truck: ${m.truck ? `${m.truck.path.map((id) => nameOf(scenario, id)).join(' → ')} (${m.truck.km} km, ${m.truck.etaMin} min)` : 'not dispatched'}`,
    `- Drone: ${m.drone.status}${m.drone.reason ? ` (${m.drone.reason})` : ''}, ${m.drone.km} km, battery left ${m.drone.batteryRemainingPct}%`,
    '',
    `> ${m.briefing}`,
    '',
    '## Loaded kits',
    header,
    ...kitRows(m.allocation.selected),
    '',
    '## Deferred kits',
    header,
    ...kitRows(m.allocation.deferred),
    '',
    '## Agent trace',
    ...m.trace.map(
      (t) => `- **${t.agent}** \`${t.tool}\` [${t.mode}, ${t.durationMs} ms]: ${t.summary}`,
    ),
    '',
  ].join('\n');
}

/** Triggers a client-side file download without any network request. */
export function downloadText(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
