import { useMemo } from 'react';
import type { MissionManifest, Scenario } from '@lumenair/core/types';
import { VIEW } from '../../../application/chartGeometry';
import type { MapDetail } from '../../../application/mapDetails';
import type { Pt, Timeline, Track } from '../../../application/playback';
import { VehicleLayer } from './VehicleLayer';

const EMPTY: readonly string[] = [];

export function truckPathOf(manifest: MissionManifest | null): readonly string[] {
  const path = manifest?.truck?.path;
  if (!path) return EMPTY;
  return path;
}

export function missionIdOf(manifest: MissionManifest | null): string | null {
  if (!manifest) return null;
  return manifest.missionId;
}

export function rendezvousOf(manifest: MissionManifest | null): string | null {
  if (!manifest) return null;
  return manifest.rendezvousNodeId;
}

export function hoveredEdgeId(hover: { kind: string; id: string } | null): string | null {
  if (!hover || hover.kind !== 'edge') return null;
  return hover.id;
}

export function chartDescription(
  scenario: Scenario,
  closedCount: number,
  windKmh: number,
  manifest: MissionManifest | null,
): string {
  const briefing = manifest ? manifest.briefing : 'No mission dispatched yet.';
  return `${scenario.title}. ${closedCount} of ${scenario.edges.length} roads closed to trucks. Wind ${windKmh} km/h from ${scenario.wind.fromDeg} degrees. ${briefing}`;
}

function reprojectTrack(track: Track, pt: (id: string) => Pt): Track {
  const points = track.ids.map(pt);
  const cum: number[] = [];
  let length = 0;
  points.forEach((p, i) => {
    const prev = points[i - 1];
    if (prev) length += Math.hypot(p.x - prev.x, p.y - prev.y);
    cum.push(length);
  });
  return { ...track, points, cum };
}

export function MovingVehicles({
  playT,
  timeline,
  pt,
}: {
  playT: number | null;
  timeline: Timeline | null;
  pt: (id: string) => Pt;
}) {
  const projected = useMemo(() => {
    if (!timeline) return null;
    return {
      ...timeline,
      truck: reprojectTrack(timeline.truck, pt),
      drone: timeline.drone ? reprojectTrack(timeline.drone, pt) : null,
    };
  }, [timeline, pt]);
  if (playT === null || projected === null) return null;
  return <VehicleLayer timeline={projected} t={playT} />;
}

export function MapTip({
  detail,
  hover,
  viewWidth = VIEW.width,
  viewHeight = VIEW.height,
  onToggleEdge,
}: {
  detail: MapDetail | null;
  hover: (Pt & { kind: string; id: string }) | null;
  viewWidth?: number;
  viewHeight?: number;
  onToggleEdge?: (edgeId: string) => void;
}) {
  if (!detail || !hover) return null;
  return (
    <div
      className="map-tip"
      aria-hidden="true"
      style={{
        left: `${(hover.x / viewWidth) * 100}%`,
        top: `${(hover.y / viewHeight) * 100}%`,
      }}
    >
      <strong>{detail.title}</strong>
      {detail.lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
      {detail.action && onToggleEdge ? <em>{detail.action}</em> : null}
    </div>
  );
}
