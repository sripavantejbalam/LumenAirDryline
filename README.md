# MedAir & RoadSync

**Autonomous Emergency Response & Supply Chain Logistics Swarm (PromptWars PS 02)**

During a monsoon flood, roads go under water and clinics are cut off. MedAir & RoadSync coordinates a hybrid fleet of trucks and drones:

- Trucks follow a **flood-weighted A\*** route to a **dry perimeter**.
- There they hand off to a drone that respects **wind-vector physics** and a **hard 20 % battery reserve**.
- The drone flies a payload chosen by an exact **0/1 knapsack on clinical urgency**.

A four-agent Gemini swarm explains each decision. Every number comes from deterministic TypeScript engines, never from the LLM.

**Live demo:** <https://medair-roadsync-seven.vercel.app/> (smoke test: 8/8 checks passing)

## Features

- **Three one-click crises:**
  - `monsoon-surge`: the river crossing is flooded, so the truck hands off to a drone at the South Levee.
  - `high-wind-abort`: a 55 km/h squall exceeds the 45 km/h drone ceiling, so the drone aborts and the truck fords receding water.
  - `dual-clinic-triage`: 11.3 kg of requests compete for one 5 kg sortie to two clinics.
- **Live what-if map.** A pure-SVG operations map with keyboard-accessible toggles for every road and ±5 km/h wind. Each change re-dispatches the swarm.
- **Swarm trace.** Shows each agent's tool, latency, status, execution mode (`gemini | fallback | demo | cached`) and token usage.
- **Mission manifest.** Shows truck and drone telemetry, loaded and deferred kits, and exports to JSON or Markdown.
- **Runs without an API key.** Demo Mode works with no key; Live AI mode needs `GEMINI_API_KEY` on the server.

## Architecture

```mermaid
flowchart LR
  UI["React + SVG command center"] -->|POST /api/dispatch| H["Handler: 4KB cap → same-origin → rate limit → Zod → LRU cache"]
  H --> O["Orchestrator"]
  O --> W["Weather Agent<br/>assess_weather"]
  O --> F["Fleet Tracker<br/>plan_fleet"]
  O --> K["Kit Broker<br/>broker_kits"]
  O --> R["Rendezvous Coordinator<br/>coordinate_rendezvous"]
  W & F & K & R --> CORE["shared/core: A* · drone physics · rendezvous · knapsack"]
  O -. live mode, parallel, ≤5 turns .-> GEM["Gemini 2.5 Flash-Lite → Flash fallback"]
```

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · API: [docs/openapi.yaml](docs/openapi.yaml) · Security: [SECURITY.md](SECURITY.md)

## PS 02 requirement → implementation

| Requirement                         | Implementation                                                                                              |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Autonomous multi-agent swarm        | `server/agents/orchestrator.ts`, `agentLoop.ts`, `prompts.ts`, `tools.ts`                                   |
| Road logistics under flooding       | `shared/core/routing.ts` (flood-weighted A\*, wading limit, operator blockages)                             |
| Aerial last mile with safety limits | `shared/core/dronePhysics.ts` (wind triangle, wind-ceiling abort, 20 % reserve floor)                       |
| Ground–air coordination             | `shared/core/rendezvous.ts` (dry-perimeter handoff vs truck-only vs hold)                                   |
| Supply prioritisation               | `shared/core/allocation.ts` (exact 0/1 knapsack on clinical urgency)                                        |
| Realistic crisis scenarios          | `shared/scenarios/index.ts`, `shared/scenarios/region.ts`                                                   |
| Operator command center             | `src/App.tsx`, `src/components/*`                                                                           |
| Auditable output                    | `MissionManifestSchema` in `shared/schemas/mission.ts`, JSON/Markdown export in `src/lib/exportManifest.ts` |

## Evaluation criteria → evidence

| Criterion             | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Security**          | Strict Zod with `.strict()` (`shared/schemas/mission.ts`); 4 KB cap, sliding-window rate limit, same-origin check, prompt-injection wrapper and sanitised errors (`server/security.ts`); CSP/HSTS headers (`vercel.json`); server-only key (`server/config.ts`). See [SECURITY.md](SECURITY.md).                                                                                                                                                                                                                                                                                                                                                                |
| **Efficiency**        | A\* on a binary heap with a per-graph node index and memoised heuristic, O((V+E) log V) (`shared/core/routing.ts`); rolling-row O(n·C) knapsack with a bit-per-cell decision table (`shared/core/allocation.ts`); single-flight de-duplication of concurrent identical dispatches plus a canonical-key TTL+LRU cache (`server/handler.ts`, `server/cache.ts`); the four Gemini agents run in parallel on `flash-lite` with a 256-token cap; the map is split into memoised layers so a playback tick re-renders only the vehicle markers (`src/components/opsMap/`); Latin-only variable fonts (3 font files instead of 14); Zod kept out of the client bundle. |
| **Accessibility**     | Landmarks, skip link, labelled fieldsets and radios, `aria-pressed` toggles, `aria-live` status, `role="alert"` errors, SVG `<title>/<desc>`, captioned tables, visible focus rings, AA-contrast tokens in both themes, `prefers-reduced-motion` (`src/styles/index.css`). Axe: 0 violations (`tests/ui-a11y.test.tsx`).                                                                                                                                                                                                                                                                                                                                        |
| **Testing**           | 71 Vitest tests in 9 files covering engines, security, orchestrator (mocked Gemini), API and adapters, UI + axe. Coverage gate is 90 % on every metric (`vitest.config.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Code quality**      | TypeScript `strict` + `noUncheckedIndexedAccess`, no `any`; typed ESLint, Prettier, knip dead-code check; every source file under 200 lines; CI runs all of these (`.github/workflows/ci.yml`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **Problem alignment** | Flood-aware ground routing, wind-aware drone physics, dry-perimeter rendezvous and clinical triage map directly onto PS 02's emergency supply-chain swarm.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Google tech**       | `@google/genai` SDK with Gemini 2.5 Flash-Lite (primary) and 2.5 Flash (fallback), function calling, per-call `AbortSignal` timeout (`server/agents/gemini.ts`); Dockerfile ready for Cloud Run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Measured results (local run, Node 24, Windows)

| Check                                        | Result                                                                                          |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `npx tsc --noEmit`                           | 0 errors                                                                                        |
| `npm run lint`                               | 0 problems                                                                                      |
| `npm run format:check`                       | All files formatted                                                                             |
| `npm run coverage`                           | **71/71 tests passed** · statements 99.34 % · branches 91.4 % · functions 99.51 % · lines 100 % |
| Axe (initial, after dispatch, error state)   | 0 violations                                                                                    |
| `npm run build`                              | JS 240.9 kB (76.1 kB gzip) · CSS 10.8 kB (3.3 kB gzip)                                          |
| `npm audit`                                  | found 0 vulnerabilities                                                                         |
| `node scripts/smoke.mjs` (local prod server) | 8/8 checks passed                                                                               |
| Tracked source size                          | ~0.36 MB across 75 files (repo limit 10 MB)                                                     |

`npm run deadcode` (knip) could not run on the development machine because Windows Application Control blocks its native parser binary. CI runs it on Linux.

## Run locally

```bash
npm ci
cp .env.example .env          # optional: add GEMINI_API_KEY for Live AI mode
npm run dev                   # http://localhost:5173 (API served by the same handlers)
npm run check                 # lint + types + format + dead code + coverage
npm run build && PORT=8080 npm start
npm run smoke -- http://127.0.0.1:8080
```

## Deploy

- **Google Cloud Run:** `gcloud run deploy medair-roadsync --source . --set-env-vars GEMINI_API_KEY=...` (uses the `Dockerfile` and listens on `$PORT`).
- **Vercel:** import the repo (framework: Vite). The functions are `api/dispatch.ts` and `api/health.ts`. Set `GEMINI_API_KEY` in Project → Environment Variables.

Verify any deployment with `node scripts/smoke.mjs <url>`; it checks health, security headers, a demo dispatch and input validation.

## Project layout

```
shared/   pure domain: Zod schemas, scenarios, deterministic engines (core/)
server/   handler, security, cache, Gemini agents, Node HTTP adapter, standalone server
api/      Vercel function adapters
src/      React UI (components, hooks, lib)
tests/    Vitest unit, integration and accessibility suites
scripts/  live smoke test
```
