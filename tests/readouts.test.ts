// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildReadouts, signedDelta, statusLine } from '@lumenair/web/lib/readouts';
import type { MissionManifest } from '@lumenair/core/types';
import type { PlanDiff } from '@lumenair/web/lib/planDiff';

const manifest = {
  missionId: 'MSN-1',
  deliveryMode: 'hybrid',
  mode: 'demo',
  totalEtaMin: 42,
  rendezvousNodeId: 'p1',
  allocation: { totalWeightKg: 8, capacityKg: 12 },
} as MissionManifest;

const diff = {
  etaDelta: 3,
  previousMode: 'truck-only',
  previousHandoffId: 'p0',
  payloadDeltaKg: -1,
} as PlanDiff;

describe('mission readouts', () => {
  it('signs a delta and stays quiet at zero', () => {
    expect(signedDelta(0, 'error')).toBeUndefined();
    expect(signedDelta(2, 'error')).toEqual({ text: '+2', tone: 'error' });
    expect(signedDelta(-2, 'error')).toEqual({ text: '−2', tone: 'ok' });
    expect(signedDelta(1, 'ok')).toEqual({ text: '+1', tone: 'ok' });
  });

  it('announces a ready mission and stays quiet otherwise', () => {
    expect(statusLine('loading', null)).toBe('Swarm dispatching…');
    expect(statusLine('error', null)).toBe('');
    expect(statusLine('success', manifest)).toContain('MSN-1 ready: hybrid, ETA 42 minutes');
  });

  it('builds the four headline figures with the previous-plan change', () => {
    const rows = buildReadouts(manifest, diff, (id) => (id === 'p1' ? 'North' : 'South'));
    expect(rows.map((row) => row.label)).toEqual([
      'Total ETA',
      'Delivery',
      'Handoff at',
      'Payload',
    ]);
    expect(rows[0]).toMatchObject({
      value: '42',
      unit: 'min',
      delta: { text: '+3', tone: 'error' },
    });
    expect(rows[2]?.delta).toEqual({ text: 'was South', tone: 'accent' });
    expect(rows[3]?.delta).toEqual({ text: '−1', tone: 'error' });
  });

  it('uses em dashes before a mission exists', () => {
    const rows = buildReadouts(null, null, (id) => id);
    expect(rows.every((row) => row.value === '—')).toBe(true);
    expect(rows.every((row) => row.delta === undefined)).toBe(true);
  });
});
