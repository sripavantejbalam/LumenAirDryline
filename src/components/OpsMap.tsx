import { useCallback, useMemo, useState } from 'react';
import { isEdgePassable } from '../../shared/core/routing';
import type { MissionManifest, Scenario } from '../../shared/types';
import { chartGeometry, VIEW } from '../lib/chartGeometry';
import { chartFrame, droneLoop, truckEdgeKeys } from '../lib/chartMath';
import { mapDetail, type HoverTarget } from '../lib/mapDetails';
import type { Pt, Timeline } from '../lib/playback';
import { ChartDefs, ChartMargin, CompassRose, Graticule, ScaleBar } from './opsMap/ChartFurniture';
import { FloodLayer } from './opsMap/FloodLayer';
import { MapLegend } from './opsMap/MapLegend';
import { NodeLayer } from './opsMap/NodeLayer';
import { RoadHitLayer } from './opsMap/RoadHitLayer';
import { RoadLayer } from './opsMap/RoadLayer';
import { RouteLayer } from './opsMap/RouteLayer';
import { VehicleLayer } from './opsMap/VehicleLayer';

interface OpsMapProps {
  scenario: Scenario;
  manifest: MissionManifest | null;
  blocked: ReadonlySet<string>;
  windKmh: number;
  busy?: boolean;
  /** Plan this one replaced, drawn as a ghost for comparison. */
  previous?: MissionManifest | null;
  /** Mission playback: minute shown and the movement timeline. */
  playT?: number | null;
  timeline?: Timeline | null;
  /** Closing/reopening a road by clicking it on the chart. */
  onToggleEdge?: (edgeId: string) => void;
}

type Hover = HoverTarget & Pt;

const EMPTY: readonly string[] = [];

/**
 * Regional operations map drawn as a hydrographic flood chart: buff land, hatched floodwater
 * with depth soundings, graticule and neatline, roads, fleet routes, handoff node and a
 * compass rose showing the wind.
 *
 * Each layer is a memoised component fed only the data it draws, so a playback tick re-renders
 * just the vehicle markers and a hover re-renders just the road hit areas and tooltip.
 */
export function OpsMap({
  scenario,
  manifest,
  blocked,
  windKmh,
  busy = false,
  previous = null,
  playT = null,
  timeline = null,
  onToggleEdge,
}: OpsMapProps) {
  const geometry = useMemo(() => chartGeometry(scenario), [scenario]);
  const frame = useMemo(() => chartFrame(geometry), [geometry]);
  const [hover, setHover] = useState<Hover | null>(null);
  const onHover = useCallback((target: HoverTarget, at: Pt) => setHover({ ...target, ...at }), []);
  const clearHover = useCallback(() => setHover(null), []);

  const truckPath = manifest?.truck?.path ?? EMPTY;
  const truckEdges = useMemo(() => truckEdgeKeys(truckPath), [truckPath]);
  const droneIds = useMemo(() => droneLoop(manifest), [manifest]);
  const ghost = useMemo(() => {
    if (!previous) return null;
    const truck = previous.truck?.path ?? EMPTY;
    const drone = droneLoop(previous);
    const changed =
      truck.join('>') !== truckPath.join('>') || drone.join('>') !== droneIds.join('>');
    return changed ? { truck, drone } : null;
  }, [previous, truckPath, droneIds]);

  const closedCount = useMemo(
    () => scenario.edges.filter((e) => !isEdgePassable(e, scenario.truck, blocked)).length,
    [scenario, blocked],
  );
  const description = `${scenario.title}. ${closedCount} of ${scenario.edges.length} roads closed to trucks. Wind ${windKmh} km/h from ${scenario.wind.fromDeg} degrees. ${
    manifest ? manifest.briefing : 'No mission dispatched yet.'
  }`;
  const detail = hover ? mapDetail(hover, scenario, manifest, blocked) : null;
  const playing = playT !== null && timeline !== null;

  return (
    <figure className="m-0">
      <div className="chart-frame chart-scroll" data-busy={busy}>
        <div className="chart-canvas" onMouseLeave={clearHover}>
          <svg
            viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
            role="img"
            aria-labelledby="map-title map-desc"
            className="chart-svg block h-auto w-full"
          >
            <title id="map-title">Regional operations map</title>
            <desc id="map-desc">{description}</desc>
            <ChartDefs frame={frame} />
            <rect width={VIEW.width} height={VIEW.height} fill="var(--sheet)" />
            <g clipPath="url(#neatline)">
              <rect x={0} y={0} width={VIEW.width} height={VIEW.height} fill="var(--land)" />
              <Graticule frame={frame} />
              <FloodLayer
                scenario={scenario}
                geometry={geometry}
                onHover={onHover}
                onLeave={clearHover}
              />
              <RoadLayer
                scenario={scenario}
                geometry={geometry}
                blocked={blocked}
                truckEdges={truckEdges}
              />
              <RouteLayer
                geometry={geometry}
                missionId={manifest?.missionId ?? null}
                truckPath={truckPath}
                droneIds={droneIds}
                ghost={ghost}
                dimmed={playing}
              />
              <RoadHitLayer
                scenario={scenario}
                geometry={geometry}
                hoveredEdgeId={hover?.kind === 'edge' ? hover.id : null}
                onHover={onHover}
                onToggleEdge={onToggleEdge}
              />
              <NodeLayer
                scenario={scenario}
                geometry={geometry}
                rendezvousNodeId={manifest?.rendezvousNodeId ?? null}
                onHover={onHover}
                onLeave={clearHover}
              />
              {playing && <VehicleLayer timeline={timeline} t={playT} />}
              <ScaleBar frame={frame} />
            </g>
            <ChartMargin frame={frame} />
            <CompassRose
              frame={frame}
              windFromDeg={scenario.wind.fromDeg}
              windKmh={windKmh}
              overCeiling={windKmh > scenario.drone.maxWindKmh}
            />
          </svg>
          {detail && hover && (
            <div
              className="map-tip"
              aria-hidden="true"
              style={{
                left: `${(hover.x / VIEW.width) * 100}%`,
                top: `${(hover.y / VIEW.height) * 100}%`,
              }}
            >
              <strong>{detail.title}</strong>
              {detail.lines.map((line) => (
                <span key={line}>{line}</span>
              ))}
              {detail.action && onToggleEdge && <em>{detail.action}</em>}
            </div>
          )}
        </div>
      </div>
      <p className="pan-hint muted mt-2 text-xs">Swipe sideways to pan the chart.</p>
      <MapLegend showGhost={ghost !== null} />
    </figure>
  );
}
