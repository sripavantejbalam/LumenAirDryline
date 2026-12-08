import type { MissionManifest } from '../../shared/types';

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

  const parts: string[] = [];
  if (etaDelta !== null && etaDelta !== 0) {
    parts.push(`ETA ${Math.abs(etaDelta)} min ${etaDelta > 0 ? 'slower' : 'faster'}`);
  } else if (current.totalEtaMin === null && previous.totalEtaMin !== null) {
    parts.push('no delivery is possible now');
  }
  if (previousMode) parts.push(`delivery changed from ${previousMode} to ${current.deliveryMode}`);
  if (previousHandoffId !== undefined && current.rendezvousNodeId && previousHandoffId) {
    parts.push(
      `handoff moved from ${nameOf(previousHandoffId)} to ${nameOf(current.rendezvousNodeId)}`,
    );
  }
  if (routeChanged && !previousMode) parts.push('route changed');
  if (payloadDeltaKg !== 0) {
    parts.push(`${Math.abs(payloadDeltaKg)} kg ${payloadDeltaKg > 0 ? 'more' : 'less'} payload`);
  }
  const summary =
    parts.length === 0
      ? 'Same plan as before.'
      : `Compared with the previous plan: ${parts.join(', ')}.`;

  return { etaDelta, previousMode, previousHandoffId, routeChanged, payloadDeltaKg, summary };
}
