// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { getScenario } from '@lumenair/core/scenarios';
import type { MissionManifest } from '@lumenair/core/types';
import { chartGeometry } from '@lumenair/web/lib/chartGeometry';
import {
  chartFrame,
  dm,
  edgeKey,
  insidePolygon,
  soundingObstacles,
  soundingSpot,
  truckEdgeKeys,
} from '@lumenair/web/lib/chartMath';
import { droneLoop } from '@lumenair/web/lib/playback';

const square = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

describe('chart math', () => {
  it('keys roads independent of direction', () => {
    expect(edgeKey('a', 'b')).toBe(edgeKey('b', 'a'));
    expect(truckEdgeKeys(['a', 'b', 'c'])).toEqual(new Set(['a|b', 'b|c']));
    expect(truckEdgeKeys([])).toEqual(new Set());
  });

  it('formats graticule labels in degrees and minutes', () => {
    expect(dm(26.0833, 'N', 'S')).toBe('26°05′N');
    expect(dm(-91.5, 'E', 'W')).toBe('91°30′W');
  });

  it('tests points against polygons', () => {
    expect(insidePolygon({ x: 5, y: 5 }, square)).toBe(true);
    expect(insidePolygon({ x: 15, y: 5 }, square)).toBe(false);
  });

  it('places soundings inside the polygon, away from obstacles', () => {
    const spot = soundingSpot(square, [{ x: 5, y: 5 }]);
    expect(insidePolygon(spot, square)).toBe(true);
    // A polygon too small for any offset falls back to its centroid.
    const tiny = square.map((p) => ({ x: p.x / 100, y: p.y / 100 }));
    expect(soundingSpot(tiny, [])).toEqual({ x: 0.05, y: 0.05 });
  });

  it('builds the chart frame and obstacles for every scenario', () => {
    for (const id of ['monsoon-surge', 'high-wind-abort', 'dual-clinic-triage'] as const) {
      const scenario = getScenario(id);
      const geometry = chartGeometry(scenario);
      const frame = chartFrame(geometry);
      expect(frame.latLines.length).toBeGreaterThan(0);
      expect(frame.lonLines.length).toBeGreaterThan(0);
      expect(frame.scalePx).toBeGreaterThan(0);
      expect(soundingObstacles(scenario, geometry)).toHaveLength(
        scenario.nodes.length * 3 + scenario.edges.length * 3,
      );
    }
  });

  it('rejects unknown node ids instead of drawing at NaN', () => {
    const geometry = chartGeometry(getScenario('monsoon-surge'));
    expect(() => geometry.pt('nope')).toThrow('Unknown road node nope');
  });

  it('builds the drone loop only for flown missions', () => {
    expect(droneLoop(null)).toEqual([]);
    const flown = { drone: { status: 'ok', launchNodeId: 'p', stops: ['c1', 'c2'] } };
    expect(droneLoop(flown as unknown as MissionManifest)).toEqual(['p', 'c1', 'c2', 'p']);
    const aborted = { drone: { status: 'abort', launchNodeId: null, stops: [] } };
    expect(droneLoop(aborted as unknown as MissionManifest)).toEqual([]);
  });
});
