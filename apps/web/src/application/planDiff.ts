import type { MissionManifest } from '@lumenair/core/types';

export interface PlanDiff {
  /** Minutes slower (positive) or faster (negative) than the previous plan; null if either has no ETA. */
  etaDelta: number | null;
  previousMode: MissionManifest['deliveryMode'] | null;
  previousHandoffId: string | null | undefined;
  routeChanged: boolean;
  payloadDeltaKg: number;
  /** One plain sentence for the operator. */
  summary: string;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function sameRoute(a: MissionManifest, b: MissionManifest): boolean {
  const pa = a.truck?.path.join('>') ?? '';
  const pb = b.truck?.path.join('>') ?? '';
  const da = a.drone.status === 'ok' ? a.drone.stops.join('>') : '';
  const db = b.drone.status === 'ok' ? b.drone.stops.join('>') : '';
  return pa === pb && da === db;
}

/** Compares a re-planned mission with the one it replaced. */
export function diffPlans(
  current: MissionManifest,
  previous: MissionManifest,
  nameOf: (id: string) => string,
): PlanDiff {
  const etaDelta =
    current.totalEtaMin !== null && previous.totalEtaMin !== null
      ? round1(current.totalEtaMin - previous.totalEtaMin)
      : null;
  const previousMode =
    previous.deliveryMode !== current.deliveryMode ? previous.deliveryMode : null;
  const previousHandoffId =
    previous.rendezvousNodeId !== current.rendezvousNodeId ? previous.rendezvousNodeId : undefined;
  const routeChanged = !sameRoute(current, previous);
  const payloadDeltaKg = round1(
    current.allocation.totalWeightKg - previous.allocation.totalWeightKg,
  );
  const diff = { etaDelta, previousMode, previousHandoffId, routeChanged, payloadDeltaKg };
  return { ...diff, summary: describeChanges(current, previous, diff, nameOf) };
}

function etaClause(
  current: MissionManifest,
  previous: MissionManifest,
  etaDelta: number | null,
): string | null {
  if (etaDelta !== null && etaDelta !== 0) {
    const direction = etaDelta > 0 ? 'slower' : 'faster';
    return `ETA ${Math.abs(etaDelta)} min ${direction}`;
  }
  if (current.totalEtaMin === null && previous.totalEtaMin !== null) {
    return 'no delivery is possible now';
  }
  return null;
}

function handoffClause(
  current: MissionManifest,
  previousHandoffId: string | null | undefined,
  nameOf: (id: string) => string,
): string | null {
  if (!previousHandoffId || !current.rendezvousNodeId) return null;
  return `handoff moved from ${nameOf(previousHandoffId)} to ${nameOf(current.rendezvousNodeId)}`;
}

function payloadClause(deltaKg: number): string | null {
  if (deltaKg === 0) return null;
  const direction = deltaKg > 0 ? 'more' : 'less';
  return `${Math.abs(deltaKg)} kg ${direction} payload`;
}

function describeChanges(
  current: MissionManifest,
  previous: MissionManifest,
  diff: Omit<PlanDiff, 'summary'>,
  nameOf: (id: string) => string,
): string {
  const mode = diff.previousMode
    ? `delivery changed from ${diff.previousMode} to ${current.deliveryMode}`
    : null;
  const route = diff.routeChanged && !diff.previousMode ? 'route changed' : null;
  const parts = [
    etaClause(current, previous, diff.etaDelta),
    mode,
    handoffClause(current, diff.previousHandoffId, nameOf),
    route,
    payloadClause(diff.payloadDeltaKg),
  ].filter((part) => part !== null);
  if (parts.length === 0) return 'Same plan as before.';
  return `Compared with the previous plan: ${parts.join(', ')}.`;
}
