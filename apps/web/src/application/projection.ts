import type { Coordinate } from '@lumenair/core/types';

interface Viewport {
  width: number;
  height: number;
  padding: number;
}

interface Projector {
  (c: Coordinate): { x: number; y: number };
}

/**
 * Builds an equirectangular projector that fits all coordinates into the viewport, preserving
 * aspect ratio (longitude scaled by cos(latitude)).
 */
export function createProjector(points: readonly Coordinate[], view: Viewport): Projector {
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const kx = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
  const spanX = Math.max((maxLon - minLon) * kx, 1e-6);
  const spanY = Math.max(maxLat - minLat, 1e-6);
  const scale = Math.min(
    (view.width - 2 * view.padding) / spanX,
    (view.height - 2 * view.padding) / spanY,
  );
  const offsetX = (view.width - spanX * scale) / 2;
  const offsetY = (view.height - spanY * scale) / 2;
  return (c) => ({
    x: offsetX + (c.lon - minLon) * kx * scale,
    y: offsetY + (maxLat - c.lat) * scale,
  });
}
