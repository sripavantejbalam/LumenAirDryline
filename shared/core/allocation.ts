import type { Allocation, MedicalKit } from '../types.js';
import { round } from './geo.js';

/** Weight resolution of the knapsack in kilograms (0.1 kg ⇒ exact for one-decimal weights). */
const WEIGHT_STEP_KG = 0.1;
const EPSILON = 1e-9;

/**
 * Exact 0/1 knapsack: chooses the subset of kits maximising total `clinicalUrgency` without
 * exceeding `capacityKg`. Weights are discretised up to 0.1 kg (never under-estimated).
 *
 * Uses a single rolling value row (iterated high → low capacity so each kit is taken at most once)
 * plus a compact bit-per-cell decision table for deterministic reconstruction:
 * O(n · C) time, O(C) value memory, O(n · C) bits of decision memory.
 */
export function allocateKits(kits: readonly MedicalKit[], capacityKg: number): Allocation {
  const capacity = Math.max(0, Math.floor(capacityKg / WEIGHT_STEP_KG + EPSILON));
  const weights = kits.map((k) => Math.ceil(k.weightKg / WEIGHT_STEP_KG - EPSILON));
  const best = new Float64Array(capacity + 1);
  const take = kits.map(() => new Uint8Array(capacity + 1));

  kits.forEach((kit, i) => {
    const w = weights[i] ?? 0;
    const row = take[i];
    if (!row) return;
    for (let c = capacity; c >= w; c -= 1) {
      const candidate = (best[c - w] ?? 0) + kit.clinicalUrgency;
      if (candidate > (best[c] ?? 0)) {
        best[c] = candidate;
        row[c] = 1;
      }
    }
  });

  const chosen = new Uint8Array(kits.length);
  let c = capacity;
  for (let i = kits.length - 1; i >= 0; i -= 1) {
    if (take[i]?.[c] === 1) {
      chosen[i] = 1;
      c -= weights[i] ?? 0;
    }
  }

  const selected: MedicalKit[] = [];
  const deferred: MedicalKit[] = [];
  let totalUrgency = 0;
  let totalWeightKg = 0;
  kits.forEach((kit, i) => {
    if (chosen[i] === 1) {
      selected.push(kit);
      totalUrgency += kit.clinicalUrgency;
      totalWeightKg += kit.weightKg;
    } else {
      deferred.push(kit);
    }
  });

  return {
    capacityKg: round(capacityKg),
    selected,
    deferred,
    totalUrgency,
    totalWeightKg: round(totalWeightKg, 2),
  };
}
