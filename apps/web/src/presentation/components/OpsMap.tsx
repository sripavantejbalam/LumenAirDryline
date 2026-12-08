import { useCallback, useMemo, useState } from 'react';
import { isEdgePassable } from '@lumenair/core/core/routing';
import type { MissionManifest, Scenario } from '@lumenair/core/types';
import { truckEdgeKeys } from '../../application/chartMath';
import { mapDetail, type HoverTarget } from '../../application/mapDetails';
import { droneLoop, type Pt, type Timeline } from '../../application/playback';
import { useLeafletGeometry } from '../hooks/useLeafletGeometry';
import { ChartDefs, CompassRose } from './opsMap/ChartFurniture';
import { FloodLayer } from './opsMap/FloodLayer';
import { MapLegend } from './opsMap/MapLegend';
import { NodeLayer } from './opsMap/NodeLayer';
import { RoadHitLayer } from './opsMap/RoadHitLayer';
import { RoadLayer } from './opsMap/RoadLayer';
import { RouteLayer } from './opsMap/RouteLayer';
import {
  MapTip,
  MovingVehicles,
  chartDescription,
  hoveredEdgeId,
  missionIdOf,
  rendezvousOf,
  truckPathOf,
} from './opsMap/mapChrome';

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
  /** Closing/reopening a road by clicking it on the map. */
  onToggleEdge?: (edgeId: string) => void;
}

type Hover = HoverTarget & Pt;

/**
 * Regional operations map backed by OpenStreetMap (Leaflet) with a synchronized SVG overlay
 * for floodwater polygons, roads, fleet routes, handoff node, moving vehicles and wind HUD.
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
  const { mapHostRef, viewWidth, viewHeight, geometry } = useLeafletGeometry(scenario);

  const [hover, setHover] = useState<Hover | null>(null);
  const onHover = useCallback((target: HoverTarget, at: Pt) => setHover({ ...target, ...at }), []);
  const clearHover = useCallback(() => setHover(null), []);

  const truckPath = truckPathOf(manifest);
  const truckEdges = useMemo(() => truckEdgeKeys(truckPath), [truckPath]);
  const droneIds = useMemo(() => droneLoop(manifest), [manifest]);
  const ghost = useMemo(() => {
    if (!previous) return null;
    const truck = truckPathOf(previous);
    const drone = droneLoop(previous);
    const sameTruck = truck.join('>') === truckPath.join('>');
    const sameDrone = drone.join('>') === droneIds.join('>');
    if (sameTruck && sameDrone) return null;
    return { truck, drone };
  }, [previous, truckPath, droneIds]);

  const closedCount = useMemo(
    () => scenario.edges.filter((e) => !isEdgePassable(e, scenario.truck, blocked)).length,
    [scenario, blocked],
  );
  const description = chartDescription(scenario, closedCount, windKmh, manifest);
  const detail = hover ? mapDetail(hover, scenario, manifest, blocked) : null;

  return (
    <figure className="m-0">
      <div className="chart-frame" data-busy={busy}>
        <div className="chart-canvas" onMouseLeave={clearHover}>
          <div ref={mapHostRef} className="osm-map-container" />
          <svg
            viewBox={`0 0 ${viewWidth} ${viewHeight}`}
            role="img"
            aria-labelledby="map-title map-desc"
            className="chart-svg osm-overlay block h-full w-full"
          >
            <title id="map-title">Regional operations map</title>
            <desc id="map-desc">{description}</desc>
            <ChartDefs />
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
              missionId={missionIdOf(manifest)}
              truckPath={truckPath}
              droneIds={droneIds}
              ghost={ghost}
              dimmed={playT !== null && timeline !== null}
            />
            <RoadHitLayer
              scenario={scenario}
              geometry={geometry}
              hoveredEdgeId={hoveredEdgeId(hover)}
              onHover={onHover}
              onToggleEdge={onToggleEdge}
            />
            <NodeLayer
              scenario={scenario}
              geometry={geometry}
              rendezvousNodeId={rendezvousOf(manifest)}
              onHover={onHover}
              onLeave={clearHover}
            />
            <MovingVehicles playT={playT} timeline={timeline} pt={geometry.pt} />
          </svg>
          <CompassRose
            windFromDeg={scenario.wind.fromDeg}
            windKmh={windKmh}
            overCeiling={windKmh > scenario.drone.maxWindKmh}
          />
          <MapTip
            detail={detail}
            hover={hover}
            viewWidth={viewWidth}
            viewHeight={viewHeight}
            onToggleEdge={onToggleEdge}
          />
        </div>
      </div>
      <MapLegend showGhost={ghost !== null} />
    </figure>
  );
}
