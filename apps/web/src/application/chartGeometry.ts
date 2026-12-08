import type { Coordinate, Scenario } from '@lumenair/core/types';
import type { Pt } from './playback';
import { createProjector } from './projection';

/** SVG viewport of the operations chart. */
export const VIEW = { width: 760, height: 470, padding: 56 };

export interface ChartGeometry {
  allPoints: Coordinate[];
  project: (c: Coordinate) => Pt;
  /** Chart position of a road node by id. */
  pt: (id: string) => Pt;
}

/** Projection shared by the chart and the playback timeline, so both agree on positions. */
export function chartGeometry(scenario: Scenario): ChartGeometry {
  const allPoints = [
    ...scenario.nodes.map((n) => n.position),
    ...scenario.floodZones.flatMap((z) => z.polygon),
  ];
  const project = createProjector(allPoints, VIEW);
  // Node positions are projected once per scenario, not on every lookup.
  const positions = new Map(scenario.nodes.map((n) => [n.id, project(n.position)]));
  const pt = (id: string): Pt => {
    const p = positions.get(id);
    if (!p) throw new Error(`Unknown road node ${id}`);
    return p;
  };
  return { allPoints, project, pt };
}
