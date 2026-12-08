# Architecture

MedAir & RoadSync splits into three layers with one rule: **every number shown to an operator comes from a pure, deterministic engine.** The LLM only narrates.

```mermaid
flowchart LR
  UI["React command center<br/>src/ (pure SVG map)"] -->|POST /api/dispatch| ADP
  subgraph ADP[Adapters]
    V["api/*.ts<br/>Vercel functions"]
    N["server/http.ts<br/>Node / Cloud Run / Vite dev"]
  end
  ADP --> H["server/handler.ts<br/>size → origin → rate limit → Zod → cache"]
  H --> O["server/agents/orchestrator.ts"]
  O --> T["server/agents/tools.ts"]
  T --> C1["shared/core/routing.ts<br/>flood-weighted A*"]
  T --> C2["shared/core/dronePhysics.ts<br/>wind triangle + battery"]
  T --> C3["shared/core/rendezvous.ts<br/>dry-perimeter handoff"]
  T --> C4["shared/core/allocation.ts<br/>0/1 knapsack"]
  O -. live mode, parallel .-> L["server/agents/agentLoop.ts<br/>≤5 turns per agent"]
  L --> G["@google/genai<br/>primary → fallback model"]
```

## Request lifecycle

1. **Adapter.** `api/dispatch.ts` on Vercel, or `server/http.ts` on Node, reads the body (4 KB cap) and the client IP.
2. **Handler.** `server/handler.ts` runs the body-size, same-origin and rate-limit checks, then Zod validation, then a cache lookup keyed on the normalised request.
3. **Deterministic swarm.** `server/agents/orchestrator.ts` runs four agent tools in sequence. All of them are pure functions:
   - **Surface & Aloft Weather Agent** (`assess_weather`): checks wind against the drone's wind ceiling and lists roads closed to trucks.
   - **Hybrid Fleet Tracker** (`plan_fleet`): runs flood-weighted A* from the depot to every dry perimeter node.
   - **Medical Kit Broker** (`broker_kits`): exact 0/1 knapsack on the drone payload, maximising clinical urgency.
   - **Rendezvous Coordinator** (`coordinate_rendezvous`): picks the handoff node with the earliest delivery whose sortie passes every safety gate. If no sortie is safe, it compares a truck-only delivery, re-optimised to truck capacity, against a hold.
4. **Narration (live mode only).** The four agents run **in parallel**. Each one is a bounded Gemini tool-calling loop (≤ 5 turns, per-call timeout, primary → fallback model). The model may call only its own tool, and that tool returns the precomputed result. If anything fails, that agent switches to `fallback` mode and keeps the deterministic numbers.
5. **Manifest.** The result is validated with `MissionManifestSchema`, cached unless it came from a fallback, and returned with a 4-step trace (durations, mode, token usage).

## Engines

| Engine     | Algorithm                                                                                                                                                                                  | Complexity           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| Routing    | A* with a haversine heuristic over a binary min-heap. Edge cost is `km × (1 + 2 × depth/wadingLimit)`. Edges that are impassable, operator-blocked or too deep are removed.                | O((V + E) log V)     |
| Drone      | Wind triangle (crosswind crab + along-track component). Energy is cruise power × time aloft × payload factor. The sortie aborts on wind ceiling, payload, stall or the 20 % reserve floor. | O(stops)             |
| Rendezvous | Every dry perimeter node is a candidate handoff. Stops are ordered by nearest neighbour. The result is compared with a truck-only delivery.                                                | O(P · (V + E) log V) |
| Allocation | Exact 0/1 knapsack dynamic programme at 0.1 kg resolution, with a decision table for reconstruction.                                                                                       | O(n · C)             |

## Frontend

`src/App.tsx` composes small components. The map is pure SVG (`OpsMap`), and the what-if controls (`MapControls`) re-dispatch on every change. The trace and manifest panels also export the manifest as JSON or Markdown. The client imports `shared/scenarios` to draw the map but never imports Zod or server code; the bundle is about 76 kB gzipped.
