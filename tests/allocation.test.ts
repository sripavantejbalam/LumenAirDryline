// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { allocateKits } from '@lumenair/core/core/allocation';
import { getScenario } from '@lumenair/core/scenarios';
import type { MedicalKit } from '@lumenair/core/types';

const kit = (sku: string, weightKg: number, clinicalUrgency: number): MedicalKit => ({
  sku,
  name: sku,
  weightKg,
  clinicalUrgency,
  destinationId: 'x',
});

describe('0/1 knapsack allocation', () => {
  it('beats the greedy-by-urgency choice', () => {
    const kits = [kit('big', 5, 60), kit('s1', 2.5, 40), kit('s2', 2.5, 40)];
    const result = allocateKits(kits, 5);
    expect(result.selected.map((k) => k.sku)).toEqual(['s1', 's2']);
    expect(result.totalUrgency).toBe(80);
    expect(result.deferred.map((k) => k.sku)).toEqual(['big']);
  });

  it('solves the tight 5 kg dual-clinic triage exactly', () => {
    const { kits } = getScenario('dual-clinic-triage');
    const result = allocateKits(kits, 5);
    let best = 0;
    for (let mask = 0; mask < 1 << kits.length; mask += 1) {
      const subset = kits.filter((_, i) => mask & (1 << i));
      const w = subset.reduce((s, k) => s + k.weightKg, 0);
      if (w <= 5 + 1e-9)
        best = Math.max(
          best,
          subset.reduce((s, k) => s + k.clinicalUrgency, 0),
        );
    }
    expect(result.totalUrgency).toBe(best);
    expect(result.totalWeightKg).toBeLessThanOrEqual(5);
    expect(result.selected.length + result.deferred.length).toBe(kits.length);
  });

  it('handles zero capacity, empty input and exact fits', () => {
    expect(allocateKits([kit('a', 1, 10)], 0).selected).toEqual([]);
    expect(allocateKits([], 5)).toMatchObject({ selected: [], deferred: [], totalUrgency: 0 });
    expect(allocateKits([kit('a', 0.3, 1), kit('b', 0.7, 1)], 1).selected).toHaveLength(2);
  });
});
