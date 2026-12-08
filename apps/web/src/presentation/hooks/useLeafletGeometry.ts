import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Coordinate, Scenario } from '@lumenair/core/types';
import { chartGeometry, VIEW, type ChartGeometry } from '../../application/chartGeometry';
import type { Pt } from '../../application/playback';

interface LeafletView {
  width: number;
  height: number;
  geometry: ChartGeometry;
}

function buildLeafletGeometry(
  map: L.Map,
  scenario: Scenario,
  allPoints: Coordinate[],
): ChartGeometry {
  const project = (c: Coordinate): Pt => {
    const p = map.latLngToContainerPoint([c.lat, c.lon]);
    return { x: p.x, y: p.y };
  };
  const positions = new Map(scenario.nodes.map((n) => [n.id, project(n.position)]));
  const pt = (id: string): Pt => {
    const p = positions.get(id);
    if (!p) throw new Error(`Unknown road node ${id}`);
    return p;
  };
  return { allPoints, project, pt };
}

/**
 * Mounts a Leaflet OpenStreetMap instance into the returned `mapHostRef` and keeps an SVG
 * `ChartGeometry` synchronized with pans, zooms, resizes, and scenario bounds.
 */
export function useLeafletGeometry(scenario: Scenario) {
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const scenarioRef = useRef(scenario);
  const fallbackGeometry = useMemo(() => chartGeometry(scenario), [scenario]);
  const allPointsRef = useRef(fallbackGeometry.allPoints);

  useEffect(() => {
    scenarioRef.current = scenario;
    allPointsRef.current = fallbackGeometry.allPoints;
  }, [scenario, fallbackGeometry.allPoints]);

  const [leafletView, setLeafletView] = useState<LeafletView | null>(null);

  useEffect(() => {
    const el = mapHostRef.current;
    if (!el) return;

    const map = L.map(el, {
      zoomControl: true,
      attributionControl: true,
      scrollWheelZoom: false,
    });
    mapRef.current = map;

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 18,
    }).addTo(map);
    L.control.scale({ imperial: false, metric: true }).addTo(map);

    const syncView = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      if (width <= 0 || height <= 0) {
        setLeafletView(null);
        return;
      }
      setLeafletView({
        width,
        height,
        geometry: buildLeafletGeometry(map, scenarioRef.current, allPointsRef.current),
      });
    };

    map.on('move zoom resize viewreset', syncView);

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize({ animate: false });
            syncView();
          })
        : null;
    observer?.observe(el);

    const raf = requestAnimationFrame(syncView);

    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      map.off('move zoom resize viewreset', syncView);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const coords = fallbackGeometry.allPoints.map((p): [number, number] => [p.lat, p.lon]);
    if (coords.length > 0) {
      map.fitBounds(L.latLngBounds(coords), { padding: [48, 48], animate: false });
    }
  }, [fallbackGeometry]);

  return {
    mapHostRef,
    viewWidth: leafletView ? leafletView.width : VIEW.width,
    viewHeight: leafletView ? leafletView.height : VIEW.height,
    geometry: leafletView ? leafletView.geometry : fallbackGeometry,
  };
}
