import { applyStormSnapshot } from '../services/storm.js';
import type { Drone, MedicalKit, Overrides, Scenario, ScenarioId, Truck } from '../types.js';
import { FLOOD_ZONES, MONSOON_EDGES, RECEDING_EDGES, REGION_NODES, buildEdges } from './region.js';

const TRUCK: Truck = { id: 'HAUL-12', speedKmh: 40, maxWadingDepthM: 0.5, maxPayloadKg: 800 };

const DRONE: Drone = {
  id: 'LUMEN-4',
  cruiseKmh: 72,
  maxPayloadKg: 5,
  batteryWh: 900,
  whPerKm: 12,
  maxWindKmh: 45,
  reservePct: 20,
};

const kit = (
  sku: string,
  name: string,
  weightKg: number,
  clinicalUrgency: number,
  destinationId: string,
): MedicalKit => ({ sku, name, weightKg, clinicalUrgency, destinationId });

const HALE_KITS: MedicalKit[] = [
  kit('AVS-02', 'Anti-venom vials ×2', 0.8, 95, 'cl-majuli'),
  kit('INS-CC', 'Insulin cold-chain pack', 1.2, 90, 'cl-majuli'),
  kit('BLD-ON', 'O-neg blood units ×2', 1.5, 88, 'cl-majuli'),
  kit('ABX-IV', 'IV antibiotics course', 1.8, 85, 'cl-majuli'),
  kit('ORS-50', 'Oral rehydration salts ×50', 2.5, 70, 'cl-majuli'),
  kit('TRM-DK', 'Trauma dressing kit', 2.2, 60, 'cl-majuli'),
];

/** The three one-click crisis presets. */
export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'monsoon-surge',
    title: 'Crestflood',
    summary:
      'Ford Bend is 1.2 m under water. Trucks must detour to a dry berm and hand off to a drone for the last mile to Hale Post.',
    depotId: 'depot-north',
    nodes: [...REGION_NODES],
    edges: buildEdges(MONSOON_EDGES),
    floodZones: FLOOD_ZONES,
    wind: { speedKmh: 18, fromDeg: 220 },
    truck: TRUCK,
    drone: DRONE,
    kits: HALE_KITS,
  },
  {
    id: 'high-wind-abort',
    title: 'Gale Stand-down',
    summary:
      'A 55 km/h squall line exceeds the drone wind ceiling. Waters are receding, so the swarm must abort air ops and ford Ford Bend by truck.',
    depotId: 'depot-north',
    nodes: [...REGION_NODES],
    edges: buildEdges(RECEDING_EDGES),
    floodZones: FLOOD_ZONES,
    wind: { speedKmh: 55, fromDeg: 240 },
    truck: TRUCK,
    drone: DRONE,
    kits: HALE_KITS,
  },
  {
    id: 'dual-clinic-triage',
    title: 'Two-Post Sort',
    summary:
      'Hale Post and Quill Clinic both request 11.3 kg of critical stock, but one drone sortie carries 5 kg. The kit sorter must triage by clinical urgency.',
    depotId: 'depot-north',
    nodes: [...REGION_NODES],
    edges: buildEdges(MONSOON_EDGES),
    floodZones: FLOOD_ZONES,
    wind: { speedKmh: 22, fromDeg: 200 },
    truck: TRUCK,
    drone: DRONE,
    kits: [
      kit('AVS-02', 'Anti-venom vials ×2', 0.8, 95, 'cl-majuli'),
      kit('INS-CC', 'Insulin cold-chain pack', 1.2, 90, 'cl-majuli'),
      kit('ORS-50', 'Oral rehydration salts ×50', 2.5, 70, 'cl-majuli'),
      kit('OXY-CL', 'Oxygen concentrator battery cell', 2.4, 92, 'cl-baro'),
      kit('OBS-EK', 'Obstetric emergency kit', 1.6, 87, 'cl-baro'),
      kit('ABX-IV', 'IV antibiotics course', 1.8, 85, 'cl-baro'),
      kit('BLD-ON', 'O-neg blood units ×2', 1.0, 40, 'cl-baro'),
    ],
  },
];

/** Looks up a preset scenario by id. */
export function getScenario(id: ScenarioId): Scenario {
  const scenario = SCENARIOS.find((s) => s.id === id);
  if (!scenario) throw new Error(`Unknown scenario ${id}`);
  return scenario;
}

interface ResolvedScenario {
  scenario: Scenario;
  blocked: ReadonlySet<string>;
}

/** Applies operator what-if overrides (road blockages, wind, fleet limits, storm time, custom kits). */
export function resolveScenario(id: ScenarioId, overrides: Overrides): ResolvedScenario {
  const base = getScenario(id);
  const validEdges = new Set(base.edges.map((e) => e.id));
  const blocked = new Set(overrides.blockedEdgeIds.filter((edgeId) => validEdges.has(edgeId)));
  const wind = {
    speedKmh: overrides.windKmh ?? base.wind.speedKmh,
    fromDeg: overrides.windFromDeg ?? base.wind.fromDeg,
  };
  const drone: Drone = {
    ...base.drone,
    maxPayloadKg: overrides.droneMaxPayloadKg ?? base.drone.maxPayloadKg,
    maxWindKmh: overrides.droneMaxWindKmh ?? base.drone.maxWindKmh,
  };
  const truck: Truck = {
    ...base.truck,
    maxWadingDepthM: overrides.truckMaxWadingM ?? base.truck.maxWadingDepthM,
  };
  const kits = overrides.customKits ?? base.kits;
  let scenario: Scenario = { ...base, wind, drone, truck, kits };
  if (overrides.stormMinute !== undefined && overrides.stormMinute > 0) {
    scenario = applyStormSnapshot(
      scenario,
      overrides.stormMinute,
      overrides.stormProfile ?? 'rising',
    );
  }
  return { scenario, blocked };
}
