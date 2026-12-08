import type { MissionManifest, RoadNode, Scenario } from '../../shared/types';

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

/** Plain-language detail for a chart feature under the pointer. */
export function mapDetail(
  target: HoverTarget,
  scenario: Scenario,
  manifest: MissionManifest | null,
  blocked: ReadonlySet<string>,
): MapDetail | null {
  const nameOf = (id: string) => scenario.nodes.find((n) => n.id === id)?.name ?? id;

  if (target.kind === 'zone') {
    const zone = scenario.floodZones.find((z) => z.id === target.id);
    if (!zone) return null;
    return {
      title: 'Floodwater',
      lines: [
        `${zone.depthM} m deep`,
        zone.depthM > scenario.truck.maxWadingDepthM
          ? `Too deep for trucks (wading limit ${scenario.truck.maxWadingDepthM} m)`
          : `Trucks can wade through (limit ${scenario.truck.maxWadingDepthM} m)`,
      ],
    };
  }

  if (target.kind === 'edge') {
    const edge = scenario.edges.find((e) => e.id === target.id);
    if (!edge) return null;
    const byOperator = blocked.has(edge.id);
    const tooDeep = edge.floodDepthM > scenario.truck.maxWadingDepthM;
    const status = byOperator
      ? 'Closed by you'
      : edge.impassable
        ? 'Washed out, closed to trucks'
        : tooDeep
          ? `Closed to trucks: deeper than the ${scenario.truck.maxWadingDepthM} m wading limit`
          : 'Open to trucks';
    const onRoute = (manifest?.truck?.path ?? []).some(
      (id, i, path) =>
        i > 0 &&
        ((path[i - 1] === edge.from && id === edge.to) ||
          (path[i - 1] === edge.to && id === edge.from)),
    );
    return {
      title: `${nameOf(edge.from)} – ${nameOf(edge.to)}`,
      lines: [
        `${edge.km} km, ${edge.floodDepthM > 0 ? `${edge.floodDepthM} m of water` : 'dry'}`,
        status,
        ...(onRoute ? ['On the current truck route'] : []),
      ],
      action: byOperator
        ? 'Click to reopen'
        : edge.impassable || tooDeep
          ? 'Click to mark as closed by you'
          : 'Click to close',
    };
  }

  const node = scenario.nodes.find((n) => n.id === target.id);
  if (!node) return null;
  const lines = [KIND_LABEL[node.kind], node.dry ? 'Above the waterline' : 'Cut off by water'];
  if (manifest) {
    const loaded = manifest.allocation.selected.filter((k) => k.destinationId === node.id);
    const deferred = manifest.allocation.deferred.filter((k) => k.destinationId === node.id);
    if (loaded.length + deferred.length > 0) {
      lines.push(`${loaded.length} kit(s) on this mission, ${deferred.length} deferred`);
    }
    if (manifest.rendezvousNodeId === node.id) lines.push('Truck hands off to the drone here');
  }
  return { title: node.name, lines };
}
