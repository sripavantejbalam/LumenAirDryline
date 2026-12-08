import { useMemo } from 'react';
import { simulateStormProgression } from '@lumenair/core/core/storm';
import type { Overrides, Scenario, StormProfile } from '@lumenair/core/types';

const PROFILES: { id: StormProfile; label: string }[] = [
  { id: 'rising', label: 'Rising surge' },
  { id: 'peak', label: 'Peak squall' },
  { id: 'receding', label: 'Receding water' },
];

export function FleetControls({
  scenario,
  overrides,
  onUpdate,
}: {
  scenario: Scenario;
  overrides: Overrides;
  onUpdate: (patch: Partial<Overrides>) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">Fleet &amp; wind parameters</legend>
      <label className="block text-xs">
        Wind direction ({scenario.wind.fromDeg}°)
        <input
          type="range"
          min={0}
          max={355}
          step={5}
          value={overrides.windFromDeg ?? scenario.wind.fromDeg}
          onChange={(e) => onUpdate({ windFromDeg: Number(e.target.value) })}
          className="mt-1 w-full"
        />
      </label>
      <label className="block text-xs">
        Drone max payload ({scenario.drone.maxPayloadKg} kg)
        <input
          type="range"
          min={2}
          max={15}
          step={0.5}
          value={overrides.droneMaxPayloadKg ?? scenario.drone.maxPayloadKg}
          onChange={(e) => onUpdate({ droneMaxPayloadKg: Number(e.target.value) })}
          className="mt-1 w-full"
        />
      </label>
      <label className="block text-xs">
        Drone wind ceiling ({scenario.drone.maxWindKmh} km/h)
        <input
          type="range"
          min={20}
          max={80}
          step={5}
          value={overrides.droneMaxWindKmh ?? scenario.drone.maxWindKmh}
          onChange={(e) => onUpdate({ droneMaxWindKmh: Number(e.target.value) })}
          className="mt-1 w-full"
        />
      </label>
      <label className="block text-xs">
        Truck wading limit ({scenario.truck.maxWadingDepthM} m)
        <input
          type="range"
          min={0.2}
          max={1.2}
          step={0.05}
          value={overrides.truckMaxWadingM ?? scenario.truck.maxWadingDepthM}
          onChange={(e) => onUpdate({ truckMaxWadingM: Number(e.target.value) })}
          className="mt-1 w-full"
        />
      </label>
      <label className="flex items-center gap-2 pt-1 text-xs font-medium">
        <input
          type="checkbox"
          checked={Boolean(overrides.multiSortie)}
          onChange={(e) => onUpdate({ multiSortie: e.target.checked })}
        />
        Enable multi-sortie battery-swap relay
      </label>
    </fieldset>
  );
}

export function StormControls({
  scenario,
  overrides,
  blocked,
  onUpdate,
}: {
  scenario: Scenario;
  overrides: Overrides;
  blocked: ReadonlySet<string>;
  onUpdate: (patch: Partial<Overrides>) => void;
}) {
  const profile: StormProfile = overrides.stormProfile ?? 'rising';
  const stormMinute = overrides.stormMinute ?? 0;
  const checkpoints = useMemo(
    () => simulateStormProgression(scenario, blocked, profile),
    [scenario, blocked, profile],
  );

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">Storm progression (T+{stormMinute} min)</legend>
      <label className="block text-xs">
        Storm profile
        <select
          value={profile}
          onChange={(e) => onUpdate({ stormProfile: e.target.value as StormProfile })}
          className="mt-1 w-full rounded border px-2 py-1 text-xs"
        >
          {PROFILES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs">
        Simulation time (0–60 min)
        <input
          type="range"
          min={0}
          max={60}
          step={15}
          value={stormMinute}
          onChange={(e) => onUpdate({ stormMinute: Number(e.target.value) })}
          className="mt-1 w-full"
        />
      </label>
      <div className="space-y-1 text-xs" role="group" aria-label="Storm checkpoints">
        {checkpoints.map((cp) => (
          <div key={cp.minute} className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onUpdate({ stormMinute: cp.minute })}
              className="pill tone-accent"
            >
              T+{cp.minute}m
            </button>
            <span>
              {cp.windKmh} km/h · {cp.deliveryMode}
            </span>
            {cp.triggerReason && <span className="pill tone-warning">Shift</span>}
          </div>
        ))}
      </div>
    </fieldset>
  );
}
