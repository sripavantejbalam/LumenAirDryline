import { nodeName } from '@lumenair/core/core/names';
import type { MissionManifest, RoadEdge, RoadNode, Scenario } from '@lumenair/core/types';

export type HoverTarget = { kind: 'node' | 'edge' | 'zone'; id: string };

export interface MapDetail {
  title: string;
  lines: string[];
  /** What a click does, for roads. */
  action?: string;
}

const KIND_LABEL: Record<RoadNode['kind'], string> = {
  depot: 'Relief depot',
  clinic: 'Clinic',
  village: 'Village',
  junction: 'Road junction',
  perimeter: 'Dry perimeter, usable as a drone handoff',
};

function zoneLines(depthM: number, wadingLimitM: number): string[] {
  const depth = `${depthM} m deep`;
  const trucks =
    depthM > wadingLimitM
      ? `Too deep for trucks (wading limit ${wadingLimitM} m)`
      : `Trucks can wade through (limit ${wadingLimitM} m)`;
  return [depth, trucks];
}

function roadStatus(edge: RoadEdge, wadingLimitM: number, blocked: ReadonlySet<string>): string {
  if (blocked.has(edge.id)) return 'Closed by you';
  if (edge.impassable) return 'Washed out, closed to trucks';
  if (edge.floodDepthM > wadingLimitM) {
    return `Closed to trucks: deeper than the ${wadingLimitM} m wading limit`;
  }
  return 'Open to trucks';
}

function roadAction(edge: RoadEdge, wadingLimitM: number, blocked: ReadonlySet<string>): string {
  if (blocked.has(edge.id)) return 'Click to reopen';
  if (edge.impassable || edge.floodDepthM > wadingLimitM) return 'Click to mark as closed by you';
  return 'Click to close';
}

function truckUsesEdge(path: readonly string[], from: string, to: string): boolean {
  for (let i = 1; i < path.length; i += 1) {
    const prev = path[i - 1];
    const id = path[i];
    if ((prev === from && id === to) || (prev === to && id === from)) return true;
  }
  return false;
}

function edgeDetail(
  edgeId: string,
  scenario: Scenario,
  manifest: MissionManifest | null,
  blocked: ReadonlySet<string>,
): MapDetail | null {
  const edge = scenario.edges.find((item) => item.id === edgeId);
  if (!edge) return null;
  const limit = scenario.truck.maxWadingDepthM;
  const water = edge.floodDepthM > 0 ? `${edge.floodDepthM} m of water` : 'dry';
  const lines = [`${edge.km} km, ${water}`, roadStatus(edge, limit, blocked)];
  if (truckUsesEdge(manifest?.truck?.path ?? [], edge.from, edge.to)) {
    lines.push('On the current truck route');
  }
  return {
    title: `${nodeName(scenario.nodes, edge.from)} – ${nodeName(scenario.nodes, edge.to)}`,
    lines,
    action: roadAction(edge, limit, blocked),
  };
}

function nodeLines(node: RoadNode, manifest: MissionManifest | null): string[] {
  const lines = [KIND_LABEL[node.kind], node.dry ? 'Above the waterline' : 'Cut off by water'];
  if (!manifest) return lines;
  const loaded = manifest.allocation.selected.filter((kit) => kit.destinationId === node.id);
  const deferred = manifest.allocation.deferred.filter((kit) => kit.destinationId === node.id);
  if (loaded.length + deferred.length > 0) {
    lines.push(`${loaded.length} kit(s) on this mission, ${deferred.length} deferred`);
  }
  if (manifest.rendezvousNodeId === node.id) lines.push('Truck hands off to the drone here');
  return lines;
}

/** Plain-language detail for a chart feature under the pointer. */
export function mapDetail(
  target: HoverTarget,
  scenario: Scenario,
  manifest: MissionManifest | null,
  blocked: ReadonlySet<string>,
): MapDetail | null {
  if (target.kind === 'zone') {
    const zone = scenario.floodZones.find((item) => item.id === target.id);
    if (!zone) return null;
    return { title: 'Floodwater', lines: zoneLines(zone.depthM, scenario.truck.maxWadingDepthM) };
  }
  if (target.kind === 'edge') return edgeDetail(target.id, scenario, manifest, blocked);
  const node = scenario.nodes.find((item) => item.id === target.id);
  if (!node) return null;
  return { title: node.name, lines: nodeLines(node, manifest) };
}
