// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { bearingDeg, haversineKm, round } from '@lumenair/core/core/geo';
import { MinHeap } from '@lumenair/core/core/minHeap';
import { findRoute, isEdgePassable } from '@lumenair/core/core/routing';
import { diamond, edge, truck } from './fixtures';

describe('geo helpers', () => {
  it('computes haversine distance and bearing', () => {
    expect(haversineKm({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111.2, 1);
    expect(haversineKm({ lat: 26, lon: 91 }, { lat: 26, lon: 91 })).toBe(0);
    expect(bearingDeg({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(0, 5);
    expect(bearingDeg({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(90, 5);
    expect(bearingDeg({ lat: 0, lon: 0 }, { lat: 0, lon: -1 })).toBeCloseTo(270, 5);
    expect(round(1.256, 2)).toBe(1.26);
    expect(round(1.25)).toBe(1.3);
  });
});

describe('MinHeap', () => {
  it('pops values in ascending priority order', () => {
    const heap = new MinHeap<string>();
    [5, 1, 4, 2, 3, 0].forEach((p) => heap.push(`p${p}`, p));
    const out: (string | undefined)[] = [];
    while (heap.size > 0) out.push(heap.pop());
    expect(out).toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p5']);
    expect(heap.pop()).toBeUndefined();
  });
});

describe('flood-weighted A* routing', () => {
  it('prefers a slightly longer dry road over a flooded shortcut', () => {
    const route = findRoute(diamond, 'a', 'd', truck);
    expect(route?.path).toEqual(['a', 'c', 'd']);
    expect(route?.km).toBe(18);
    expect(route?.floodRisk).toBe(0);
    expect(route?.etaMin).toBe(27);
  });

  it('uses the flooded edge (with slowdown and risk) when the dry road is blocked', () => {
    const route = findRoute(diamond, 'a', 'd', truck, new Set(['cd']));
    expect(route?.path).toEqual(['a', 'b', 'd']);
    expect(route?.floodRisk).toBe(0.6);
    expect(route?.etaMin).toBeGreaterThan(24);
  });

  it('blocks edges deeper than the wading limit and impassable edges', () => {
    const graph = {
      nodes: diamond.nodes,
      edges: [
        edge('ab', 'a', 'b', 8),
        edge('bd', 'b', 'd', 8, 0.9),
        edge('ac', 'a', 'c', 9, 0, true),
      ],
    };
    expect(findRoute(graph, 'a', 'd', truck)).toBeNull();
    expect(isEdgePassable(graph.edges[1]!, truck, new Set())).toBe(false);
    expect(isEdgePassable(graph.edges[0]!, truck, new Set(['ab']))).toBe(false);
  });

  it('handles trivial and unknown endpoints', () => {
    expect(findRoute(diamond, 'a', 'a', truck)).toEqual({
      path: ['a'],
      km: 0,
      etaMin: 0,
      floodRisk: 0,
    });
    expect(findRoute(diamond, 'a', 'zzz', truck)).toBeNull();
    expect(findRoute(diamond, 'zzz', 'a', truck)).toBeNull();
  });

  it('treats any water as full risk for a zero-wading vehicle', () => {
    const noWade = { ...truck, maxWadingDepthM: 0 };
    expect(findRoute(diamond, 'a', 'd', noWade)?.path).toEqual(['a', 'c', 'd']);
    const wet = { nodes: diamond.nodes, edges: [edge('ab', 'a', 'b', 8, 0)] };
    expect(findRoute(wet, 'a', 'b', noWade)?.floodRisk).toBe(0);
  });
});
