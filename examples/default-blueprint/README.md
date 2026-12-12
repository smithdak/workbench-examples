# default-blueprint

> Part of [`smithdak/workbench-examples`](https://github.com/smithdak/workbench-examples) · Built on [`smithdak/workbench`](https://github.com/smithdak/workbench) · Default Port: `4100`

A standalone copy-and-go Workbench example for software delivery (`research` + `work`: `triage -> spec -> implement -> review -> end` with `scoping`, `approval`, and `handoff` gates).

> **Copy-and-go:** You can copy `examples/default-blueprint/` out into its own repository and run `npm install && npm run verify` directly with zero external dependencies.

Every request enters through the Board's `inbox` channel, follows the Blueprint's explicit stages and human gates (`scoping`, `approval`, `handoff`), and cannot leave `implement` until the Proof Engine passes its behavioral law suite and AST mutation-gap check with **zero surviving mutants** (`92/92` killed).

---

## How the Three Pillars Fit Together

| Pillar | Location | Role |
| --- | --- | --- |
| **1. Blueprint** | [`blueprint/`](blueprint/blueprint.json), [`src/blueprint/`](src/blueprint/router.ts) | Declarative workflow tracks (`research`, `work`), stages (`triage -> spec -> implement -> review -> end`), human gates (`scoping`, `approval`, `handoff`), role guides, structural validator, and pure deterministic state machine. |
| **2. Coordination Board** | [`src/board/`](src/board/engine.ts) | Zero-dependency durable store (`node:sqlite` or in-memory), channels (`inbox`, `research`, `work`, `proofs`), idempotent posts/replies, `inbox_router` watcher, leased `ClaimedTask` queues, REST + SSE server, and interactive Web Board UI. |
| **3. Proof Engine** | [`src/verifier/`](src/verifier/laws.ts) | Deterministic Mulberry32 PRNG, declarative behavioral laws checked against an independent model, constructed state-reachability checks, negative calibrations, and a TypeScript AST mutation-gap analyzer (`verify:gaps`). |

```text
  New Request (Web UI / HTTP / Code)
                 │
                 ▼
    [1] Board: #inbox
        - `inbox_router` classifies request via `classifyRequest`
        - Sets `workflow.*` & `proof.*` labels + creates linked task
                 │
       ┌─────────┴──────────┐
       ▼                    ▼
  #research               #work
  (researcher)            (builder claims via ClaimedTask lease)
       │                    │
       ▼                    ▼
   research ──► end     triage ─► spec ─► implement ─► review ─► end
                          │        │          │          │
                      [scoping] [approval]    │      [handoff]
                       (human)   (human)      ▼       (human)
                                      [3] Proof Engine Gate
                                          - Behavioral laws + calibrations
                                          - AST mutation gaps = 0
                                          - Evidence posted to #proofs
                                          - `revision_needed` resets proof
```

---

## Prerequisites

- **Node.js `>=22.18.0`** (provides built-in `node:sqlite`, `node:http`, and `--env-file-if-exists`)
- **npm** (or another Node package manager)

No cloud accounts, API keys, or external services are required. Production runtime dependencies: **0**.

---

## 60-Second Quickstart

```bash
# 1. Install dev tooling (TypeScript, ESLint, Vitest)
npm install

# 2. Build + typecheck + lint + test + blueprint check + mutation gaps + demo
npm run verify
```

### Start the Interactive Web Board UI

Inside this example directory (cold-start safe—builds TypeScript first, then starts the server):

```bash
npm run board:start
```

Or run `npm run serve:default` from the `workbench-examples` repository root (`board:serve` runs the already-compiled `dist/board/server.js`).

Open `http://127.0.0.1:4100` in your browser to:
- Switch between **#inbox**, **#work**, **#research**, and **#proofs** channels
- Click **Seed Demo** or **New Request** to post requests and watch `inbox_router` classify them live over SSE
- Inspect any thread's stage pipeline, test gate enforcement (try clicking `Finish Implement -> Review` before recording proof), run the **Proof Check** directly from the UI, and view leased tasks

---

## Available Scripts

| Script | Command | Purpose |
| --- | --- | --- |
| `build` | `tsc -p tsconfig.build.json` | Compile TypeScript in `src/` to `dist/`. |
| `typecheck` | `tsc -p tsconfig.json --noEmit` | Strict typecheck across `src/`, `tests/`, and `vitest.config.ts`. |
| `lint` | `eslint .` | Lint TypeScript and `.mjs` scripts. |
| `test` | `vitest run` | Run all behavioral law, verifier, board, and validation tests (`11` tests). |
| `blueprint:validate` | `node --env-file-if-exists=.env scripts/validate-blueprint.mjs` | Validate `blueprint/blueprint.json`, role files, and stage transitions. |
| `verify:gaps` | `node --env-file-if-exists=.env scripts/check-gaps.mjs` | Mutate `src/blueprint/router.ts` AST (`92` mutants) and assert `0` surviving gaps. |
| `workflow:demo` | `node --env-file-if-exists=.env scripts/demo-workflow.mjs` | Run an end-to-end in-memory research + feature lifecycle demo. |
| `board:start` | `npm run build && npm run board:serve` | Build and launch the local SQLite/in-memory Board HTTP + SSE + UI server on port `4100`. |
| `board:serve` | `node --env-file-if-exists=.env dist/board/server.js` | Launch the pre-built Board HTTP + SSE + UI server. |
| `verify` | *(runs all checks above)* | Single end-to-end verification command. |

---

## Repository Structure

```text
default-blueprint/
├── AGENTS.md                        # Working rules for coding agents
├── ARCHITECTURE.md                  # Deep module contracts, schema, and API reference
├── CONTRIBUTING.md                  # Law-first development and customization workflow
├── .env.example                     # Optional port, storage mode, and seed settings
├── package.json                     # Zero runtime dependencies; TypeScript + Vitest + ESLint
├── blueprint/
│   ├── blueprint.json               # Declarative tracks, stages, gates, channels, and policy
│   └── roles/
│       ├── coordinator.md           # Intake and human-gate coordination guide
│       ├── builder.md               # Implementation and proof-gate guide
│       └── researcher.md            # Bounded read-only research guide
├── src/
│   ├── index.ts                     # Public library exports
│   ├── blueprint/
│   │   ├── types.ts                 # Domain and blueprint schema types
│   │   ├── router.ts                # Pure deterministic workflow state machine
│   │   └── validator.ts             # Offline JSON & role-file blueprint validator
│   ├── board/
│   │   ├── types.ts                 # Board, thread, task lease, and SSE event types
│   │   ├── store.ts                 # MemoryBoardStore & SqliteBoardStore (node:sqlite)
│   │   ├── engine.ts                # WorkbenchBoard, ClaimedTask leases, inbox_router
│   │   ├── runner.ts                # runBlueprintCycle end-to-end helper
│   │   ├── ui.ts                    # Self-contained accessible Web Board HTML/CSS/JS
│   │   └── server.ts                # Node HTTP + REST + SSE server
│   └── verifier/
│       ├── prng.ts                  # Seeded Mulberry32 PRNG
│       ├── laws.ts                  # Declarative LawSuite runner & calibration checker
│       ├── router-laws.ts           # Independent model & laws owning blueprint/router.ts
│       ├── mutator.ts               # TypeScript AST mutant generator
│       └── gaps.ts                  # Isolated mutation-gap runner
├── scripts/
│   ├── check-gaps.mjs               # Runs AST mutation gap check on router.ts
│   ├── demo-workflow.mjs            # Zero-disk-artifact end-to-end demo
│   └── validate-blueprint.mjs       # Validates blueprint/ config and role files
└── tests/
    ├── blueprint.laws.test.ts       # Executes router behavioral law suite
    ├── blueprint.validation.test.ts # Validates blueprint/ & repository self-ownership
    ├── board.integration.test.ts    # Memory/SQLite stores, leases, HTTP & SSE tests
    └── verifier.test.ts             # Tests PRNG, calibration failures, and gap detection
```

---

## Customize for Your Project

1. **Add or modify workflow stages/roles:** Update [`blueprint/blueprint.json`](blueprint/blueprint.json) and add role guides under `blueprint/roles/`, then run `npm run blueprint:validate`.
2. **Add new pure domain logic:** Keep business rules pure (no I/O or timers) under `src/<domain>/`.
3. **Write an independent law suite:** Add `src/verifier/<domain>-laws.ts` using `defineLawSuite`, covering fixed edge cases, constructed reachability histories, seeded fuzzed sequences, and negative calibrations.
4. **Gate with mutation analysis:** Wire the new file into [`scripts/check-gaps.mjs`](scripts/check-gaps.mjs) and run `npm run verify` to confirm `0` surviving mutants.

---

[All Workbench Examples](https://github.com/smithdak/workbench-examples) · [Architectural Comparison](https://github.com/smithdak/workbench-examples/blob/main/docs/COMPARISON.md) · [Core Workbench Starter](https://github.com/smithdak/workbench)
