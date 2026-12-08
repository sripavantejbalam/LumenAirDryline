import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { resolveScenario } from '@lumenair/core/scenarios';
import type { DispatchRequestInput, Overrides, Scenario, ScenarioId } from '@lumenair/core/types';
import type { DispatchMode } from '../components/ScenarioControls';

interface Plan {
  scenarioId: ScenarioId;
  overrides: Overrides;
}

const freshPlan = (scenarioId: ScenarioId): Plan => ({
  scenarioId,
  overrides: { blockedEdgeIds: [] },
});

function withEdgeToggled(plan: Plan, edgeId: string): Plan {
  const ids = plan.overrides.blockedEdgeIds;
  const blockedEdgeIds = ids.includes(edgeId)
    ? ids.filter((id) => id !== edgeId)
    : [...ids, edgeId];
  return { ...plan, overrides: { ...plan.overrides, blockedEdgeIds } };
}

export interface MissionPlan {
  scenario: Scenario;
  scenarioId: ScenarioId;
  overrides: Overrides;
  blocked: ReadonlySet<string>;
  windKmh: number;
  toggleEdge: (edgeId: string) => void;
  changeWind: (windKmh: number) => void;
  updateOverrides: (patch: Partial<Overrides>) => void;
  resetPlan: () => void;
  changeScenario: (id: ScenarioId) => void;
  redispatch: () => void;
}

/**
 * Operator plan (scenario, closed roads, wind, designer & storm overrides) and dispatch.
 * Typing a note does not change the plan, so the map stays still until the operator re-dispatches.
 */
export function useMissionPlan(
  note: string,
  mode: DispatchMode,
  dispatch: (request: DispatchRequestInput) => Promise<void>,
): MissionPlan {
  const [plan, setPlan] = useState<Plan>(() => freshPlan('monsoon-surge'));
  const resolved = useMemo(
    () => resolveScenario(plan.scenarioId, plan.overrides),
    [plan.scenarioId, plan.overrides],
  );
  const { scenario, blocked } = resolved;

  const dispatchPlan = useEffectEvent((next: Plan) => {
    void dispatch({ scenarioId: next.scenarioId, note, mode, overrides: next.overrides });
  });
  useEffect(() => {
    dispatchPlan(plan);
  }, [plan]);

  const toggleEdge = useCallback(
    (edgeId: string) => setPlan((current) => withEdgeToggled(current, edgeId)),
    [],
  );
  const changeWind = useCallback((windKmh: number) => {
    setPlan((current) => ({ ...current, overrides: { ...current.overrides, windKmh } }));
  }, []);
  const updateOverrides = useCallback((patch: Partial<Overrides>) => {
    setPlan((current) => ({ ...current, overrides: { ...current.overrides, ...patch } }));
  }, []);
  const resetPlan = useCallback(() => setPlan((current) => freshPlan(current.scenarioId)), []);
  const changeScenario = useCallback((id: ScenarioId) => setPlan(freshPlan(id)), []);
  const redispatch = useCallback(() => setPlan((current) => ({ ...current })), []);

  return {
    scenario,
    scenarioId: plan.scenarioId,
    overrides: plan.overrides,
    blocked,
    windKmh: scenario.wind.speedKmh,
    toggleEdge,
    changeWind,
    updateOverrides,
    resetPlan,
    changeScenario,
    redispatch,
  };
}
