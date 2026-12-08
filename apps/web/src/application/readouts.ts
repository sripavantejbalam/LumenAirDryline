import type { MissionManifest } from '@lumenair/core/types';
import type { PlanDiff } from './planDiff';

export interface Readout {
  label: string;
  value: string;
  unit?: string;
  /** Change from the previous plan, shown beside the value. */
  delta?: { text: string; tone: 'ok' | 'error' | 'accent' };
}

/** Signed change label. `upTone` is the colour when the number goes up (ETA up is bad, payload up is good). */
export function signedDelta(delta: number, upTone: 'ok' | 'error'): Readout['delta'] {
  if (delta === 0) return undefined;
  return {
    text: `${delta > 0 ? '+' : '−'}${Math.abs(delta)}`,
    tone: delta > 0 ? upTone : oppositeTone(upTone),
  };
}

function oppositeTone(tone: 'ok' | 'error'): 'ok' | 'error' {
  return tone === 'ok' ? 'error' : 'ok';
}

/** Status sentence under the map title. Empty when there is nothing new to announce. */
export function statusLine(status: string, manifest: MissionManifest | null): string {
  if (status === 'loading') return 'Swarm dispatching…';
  if (status !== 'success' || !manifest) return '';
  const eta = manifest.totalEtaMin ?? 'n/a';
  return `Mission ${manifest.missionId} ready: ${manifest.deliveryMode}, ETA ${eta} minutes (${manifest.mode} mode).`;
}

function handoffDelta(diff: PlanDiff | null, nameOf: (id: string) => string): Readout['delta'] {
  if (!diff?.previousHandoffId) return undefined;
  return { text: `was ${nameOf(diff.previousHandoffId)}`, tone: 'accent' };
}

function etaReadout(manifest: MissionManifest | null, diff: PlanDiff | null): Readout {
  const eta = manifest ? manifest.totalEtaMin : null;
  const missing = eta == null;
  const delta = diff ? diff.etaDelta : null;
  return {
    label: 'Total ETA',
    value: missing ? '—' : String(eta),
    unit: missing ? undefined : 'min',
    delta: signedDelta(delta ?? 0, 'error'),
  };
}

function deliveryReadout(manifest: MissionManifest | null, diff: PlanDiff | null): Readout {
  const previous = diff ? diff.previousMode : null;
  return {
    label: 'Delivery',
    value: manifest ? manifest.deliveryMode : '—',
    delta: previous ? { text: `was ${previous}`, tone: 'accent' } : undefined,
  };
}

function handoffReadout(
  manifest: MissionManifest | null,
  diff: PlanDiff | null,
  nameOf: (id: string) => string,
): Readout {
  const id = manifest ? manifest.rendezvousNodeId : null;
  return {
    label: 'Handoff at',
    value: id ? nameOf(id) : '—',
    delta: handoffDelta(diff, nameOf),
  };
}

function payloadReadout(manifest: MissionManifest | null, diff: PlanDiff | null): Readout {
  const delta = diff ? diff.payloadDeltaKg : null;
  return {
    label: 'Payload',
    value: manifest ? String(manifest.allocation.totalWeightKg) : '—',
    unit: manifest ? `/ ${manifest.allocation.capacityKg} kg` : undefined,
    delta: signedDelta(delta ?? 0, 'ok'),
  };
}

/** Four headline figures for the current mission, each with its change from the previous plan. */
export function buildReadouts(
  manifest: MissionManifest | null,
  diff: PlanDiff | null,
  nameOf: (id: string) => string,
): Readout[] {
  return [
    etaReadout(manifest, diff),
    deliveryReadout(manifest, diff),
    handoffReadout(manifest, diff, nameOf),
    payloadReadout(manifest, diff),
  ];
}
