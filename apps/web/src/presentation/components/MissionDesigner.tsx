import { useMemo, useState } from 'react';
import type { MedicalKit, Overrides, Scenario } from '@lumenair/core/types';
import { FleetControls, StormControls } from './DesignerPanels';

interface MissionDesignerProps {
  scenario: Scenario;
  overrides: Overrides;
  blocked: ReadonlySet<string>;
  onUpdate: (patch: Partial<Overrides>) => void;
}

/** Interactive designer for storm progression, fleet limits, multi-sortie relay, and custom kits. */
export function MissionDesigner({ scenario, overrides, blocked, onUpdate }: MissionDesignerProps) {
  const [kitName, setKitName] = useState('');
  const [kitWeight, setKitWeight] = useState('1.4');
  const [kitUrgency, setKitUrgency] = useState('82');
  const clinics = useMemo(
    () => scenario.nodes.filter((n) => n.kind === 'clinic'),
    [scenario.nodes],
  );
  const [kitDest, setKitDest] = useState(() => clinics[0]?.id ?? '');
  const resolvedDest = clinics.some((c) => c.id === kitDest)
    ? kitDest
    : (clinics[0]?.id ?? kitDest);

  const addCustomKit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = kitName.trim();
    const weight = Number(kitWeight);
    const urgency = Math.round(Number(kitUrgency));
    if (!trimmed || !Number.isFinite(weight) || weight <= 0 || urgency < 1 || urgency > 100) return;
    const current = overrides.customKits ?? scenario.kits;
    const next: MedicalKit = {
      sku: `CST-${String(current.length + 1).padStart(2, '0')}`,
      name: trimmed,
      weightKg: Math.round(weight * 10) / 10,
      clinicalUrgency: urgency,
      destinationId: resolvedDest,
    };
    onUpdate({ customKits: [...current, next] });
    setKitName('');
  };

  return (
    <details className="card no-print mt-4" data-testid="mission-designer">
      <summary className="cursor-pointer font-semibold">
        Mission designer, multi-sortie relay &amp; storm simulator
      </summary>
      <div className="mt-4 grid gap-5 md:grid-cols-3">
        <FleetControls scenario={scenario} overrides={overrides} onUpdate={onUpdate} />
        <StormControls
          scenario={scenario}
          overrides={overrides}
          blocked={blocked}
          onUpdate={onUpdate}
        />
        <form onSubmit={addCustomKit} className="space-y-2">
          <p className="text-sm font-semibold">Add custom medical kit</p>
          <label className="block text-xs">
            Kit name
            <input
              type="text"
              value={kitName}
              onChange={(e) => setKitName(e.target.value)}
              placeholder="e.g. Pediatric oxygen mask"
              className="mt-1 w-full rounded border px-2 py-1 text-xs"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs">
              Weight (kg)
              <input
                type="number"
                min={0.1}
                max={20}
                step={0.1}
                value={kitWeight}
                onChange={(e) => setKitWeight(e.target.value)}
                className="mt-1 w-full rounded border px-2 py-1 text-xs"
              />
            </label>
            <label className="block text-xs">
              Urgency (1–100)
              <input
                type="number"
                min={1}
                max={100}
                value={kitUrgency}
                onChange={(e) => setKitUrgency(e.target.value)}
                className="mt-1 w-full rounded border px-2 py-1 text-xs"
              />
            </label>
          </div>
          <label className="block text-xs">
            Target clinic
            <select
              value={kitDest}
              onChange={(e) => setKitDest(e.target.value)}
              className="mt-1 w-full rounded border px-2 py-1 text-xs"
            >
              {clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button type="submit" className="btn btn-accent text-xs">
              Add kit &amp; re-plan
            </button>
            {overrides.customKits && (
              <button
                type="button"
                onClick={() => onUpdate({ customKits: undefined })}
                className="btn text-xs"
              >
                Reset kits
              </button>
            )}
          </div>
        </form>
      </div>
    </details>
  );
}
