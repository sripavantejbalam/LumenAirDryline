import type { Allocation, MedicalKit } from '../types.js';
import { round } from './geo.js';

/** Weight resolution of the knapsack in kilograms (0.1 kg ⇒ exact for one-decimal weights). */
const WEIGHT_STEP_KG = 0.1;
const EPSILON = 1e-9;

/**
 * Exact 0/1 knapsack: chooses the subset of kits maximising total `clinicalUrgency` without
 * exceeding `capacityKg`. Weights are discretised up to 0.1 kg (never under-estimated), giving an
 * O(n · C) dynamic programme with a full decision table for deterministic reconstruction.
 */
export function allocateKits(kits: readonly MedicalKit[], capacityKg: number): Allocation {
  const capacity = Math.max(0, Math.floor(capacityKg / WEIGHT_STEP_KG + EPSILON));
  const weights = kits.map((k) => Math.ceil(k.weightKg / WEIGHT_STEP_KG - EPSILON));
  let best = new Array<number>(capacity + 1).fill(0);
  const take: Uint8Array[] = [];

  kits.forEach((kit, i) => {
    const w = weights[i] as number;
    const next = best.slice();
    const row = new Uint8Array(capacity + 1);
    for (let c = w; c <= capacity; c += 1) {
      const candidate = (best[c - w] as number) + kit.clinicalUrgency;
      if (candidate > (next[c] as number)) {
        next[c] = candidate;
        row[c] = 1;
      }
    }
    take.push(row);
    best = next;
  });

  const chosen = new Set<number>();
  let c = capacity;
  for (let i = kits.length - 1; i >= 0; i -= 1) {
    if (take[i]?.[c] === 1) {
      chosen.add(i);
      c -= weights[i] as number;
    }
  }

  const selected = kits.filter((_, i) => chosen.has(i));
  return {
    capacityKg: round(capacityKg),
    selected,
    deferred: kits.filter((_, i) => !chosen.has(i)),
    totalUrgency: selected.reduce((sum, k) => sum + k.clinicalUrgency, 0),
    totalWeightKg: round(
      selected.reduce((sum, k) => sum + k.weightKg, 0),
      2,
    ),
  };
}
