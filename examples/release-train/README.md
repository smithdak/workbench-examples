# release-train

> Part of [`smithdak/workbench-examples`](https://github.com/smithdak/workbench-examples) · Built on [`smithdak/workbench`](https://github.com/smithdak/workbench) · Default Port: `4102`

A standalone copy-and-go Workbench example modeling **progressive canary release trains**: `standard` (`minor`/`major`) and `hotfix` tracks, `hotfix_approval` and freeze `prod_signoff` gates, dual-condition canary/production promotion guards (verified proof **plus** healthy canary telemetry), deterministic `rollback_review` resets (`121/121` AST mutants killed, `0` surviving), and terminal outcome auditing (`shipped` vs `rolled_back`).

> **Copy-and-go:** You can copy `examples/release-train/` out into its own repository and run `npm install && npm run verify` directly with zero external dependencies.

Every release request enters `#releases`, is classified by `release_router` (`classifyRelease`), blocks linked rollout tasks automatically when `hotfix_approval`, `prod_signoff`, or `rollback_review` is open, enforces proof checks before entering `canary` and both proof + `canaryHealthy === true` before promoting to `prod`, and records terminal audit entries in `#audits`.

---

## How the Three Pillars Fit Together

| Pillar | Location | Role |
| --- | --- | --- |
| **1. Blueprint** | [`blueprint/blueprint.json`](blueprint/blueprint.json), [`src/blueprint/`](src/blueprint/router.ts) | Declarative tracks (`standard`, `hotfix`), stages (`candidate -> staging -> canary -> prod -> end`), human gates (`hotfix_approval`, `prod_signoff`, `rollback_review`), role guides (`release-manager`, `deployer`, `qa-auditor`), structural validator, and pure deterministic router. |
| **2. Coordination Board** | [`src/board/`](src/board/engine.ts) | Zero-dependency durable store (`node:sqlite` or in-memory), channels (`releases`, `rollouts`, `audits`, `proofs`), idempotent posts/replies, `release_router` watcher, leased `ClaimedTask` queues, REST + SSE server, and interactive Web Board UI. |
| **3. Proof Engine** | [`src/verifier/`](src/verifier/laws.ts) | Deterministic Mulberry32 PRNG, `createReleaseLawSuite` checked against an independent behavioral model, constructed state-reachability checks, negative calibrations, and a TypeScript AST mutation-gap analyzer (`verify:gaps`). |

```text
  New Release Request (Web UI / HTTP / Code)
                 │
                 ▼
    [1] Board: #releases
        - `release_router` classifies release via `classifyRelease(kind, duringFreeze)`
        - Sets `release.*` & `proof.*` labels + creates linked task in #rollouts
                 │
       ┌─────────┴──────────────────────────┐
       ▼                                    ▼
  track: standard                      track: hotfix
  (minor / major)                      (opens [hotfix_approval] immediately)
       │                                    │
       ▼                                    ▼
   candidate ─► staging                 candidate ─► [hotfix_approval]
                  │                                        │
                  └──────────────┬─────────────────────────┘
                                 ▼
                      [3] Proof Engine Gate
                      (`start_canary` requires passed + 0 mutants)
                                 │
                                 ▼
                               canary ──► `record_canary_health(true)` ──► `promote_to_prod`
                                 │                                           │
                    (unhealthy / rollback)                      ┌────────────┴────────────┐
                                 │                              ▼                         ▼
                                 │                    (freeze / major)            (standard minor)
                                 ▼                    [prod_signoff]                     prod
                         [rollback_review] ◄───────────┘        │                         │
                                 │                              └────────────┬────────────┘
                                 ▼                                           ▼
                       end (rolled_back -> #audits)                end (shipped -> #audits)
```

---

## Classification, Promotion & Rollback Rules

| Release Request | Track | Initial Gate | Freeze Signoff (`prod_signoff`) | Canary Path |
| --- | --- | --- | --- | --- |
| `kind: 'minor'`, `duringFreeze: false` | `standard` | `null` | `false` | `candidate -> staging -> canary -> prod -> end` |
| `kind: 'major'` or `duringFreeze: true` | `standard` | `null` | `true` | `candidate -> staging -> canary -> [prod_signoff] -> prod -> end` |
| `kind: 'hotfix'` | `hotfix` | `hotfix_approval` | `duringFreeze` | `candidate -> [hotfix_approval] -> canary -> prod -> end` |

- **Canary entry guard (`start_canary`):** Rejected with `proof_required` unless `proofStatus === 'passed'` and `survivingMutants === 0`.
- **Production promotion guard (`promote_to_prod`):** Requires **both** valid proof (`proof_required` if missing) **and** `canaryHealthy === true` (`canary_unhealthy` if false or unrecorded).
- **Freeze / Major gate:** When `requiresFreezeSignoff` is `true`, `promote_to_prod` opens `prod_signoff` rather than moving directly to `prod`.
- **Rollback reset:** Any `trigger_rollback` (from `staging`, `prod`, or `prod_signoff`) or `record_canary_health({ canaryHealthy: false })` opens `rollback_review`, clears `canaryHealthy` to `false`, and resets `proofStatus` to `'not_run'`. `confirm_rollback` closes with `outcome: 'rolled_back'` and writes an audit thread to `#audits`.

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

Or run `npm run serve:release` from the `workbench-examples` repository root (`board:serve` runs the already-compiled `dist/board/server.js`).

Open `http://127.0.0.1:4102` in your browser to:
- Switch between **#releases**, **#rollouts**, **#audits**, and **#proofs** channels
- Click **Seed Demo** (creates `Release v2.4.0 (minor)` and freeze `Release v2.4.1 (hotfix)`) or submit new release candidates
- Test proof, canary health, freeze signoff, and rollback gates live over SSE
- Click **Run Proof Check** to execute `createReleaseLawSuite` and record evidence onto the active release

### Quick REST Check

```bash
# Seed demo releases and promote v2.4.0 to staging
curl -s -X POST http://127.0.0.1:4102/api/demo/seed
curl -s -X POST http://127.0.0.1:4102/api/threads/demo-rel-minor/events \
  -H "content-type: application/json" \
  -d '{"actor":"deployer","event":{"type":"deploy_staging"}}'
```

---

## Available Scripts

| Script | Command | Purpose |
| --- | --- | --- |
| `build` | `tsc -p tsconfig.build.json` | Compile TypeScript in `src/` to `dist/`. |
| `typecheck` | `tsc -p tsconfig.json --noEmit` | Strict typecheck across `src/`, `tests/`, and `vitest.config.ts`. |
| `lint` | `eslint .` | Lint TypeScript and `.mjs` scripts. |
| `test` | `vitest run` | Run all behavioral law, verifier, board, and validation tests (`6` tests). |
| `blueprint:validate` | `node --env-file-if-exists=.env scripts/validate-blueprint.mjs` | Validate `blueprint/blueprint.json`, role files, and stage transitions. |
| `verify:gaps` | `node --env-file-if-exists=.env scripts/check-gaps.mjs` | Mutate `src/blueprint/router.ts` AST (`121` mutants) and assert `0` surviving gaps. |
| `workflow:demo` | `node --env-file-if-exists=.env scripts/demo-workflow.mjs` | Run an end-to-end minor ship + hotfix rollback demo asserting 2 gate rejections. |
| `board:start` | `npm run build && npm run board:serve` | Build and launch the local SQLite/in-memory Board HTTP + SSE + UI server on port `4102`. |
| `board:serve` | `node --env-file-if-exists=.env dist/board/server.js` | Launch the pre-built Board HTTP + SSE + UI server. |
| `verify` | *(runs all checks above)* | Single end-to-end verification command. |

---

## Directory Structure

```text
release-train/
├── .env.example                     # Default PORT=4102, HOST=127.0.0.1, SQLite & seed settings
├── LICENSE                          # MIT License
├── package.json                     # Zero runtime dependencies; TypeScript + Vitest + ESLint
├── blueprint/
│   ├── blueprint.json               # Tracks (standard, hotfix), stages, gates, channels, and policy
│   └── roles/
│       ├── release-manager.md       # Hotfix approval, freeze signoff, and rollback review guide
│       ├── deployer.md              # Staging, canary telemetry, and production promotion guide
│       └── qa-auditor.md            # Proof suite execution and terminal audit guide
├── src/
│   ├── index.ts                     # Public library exports
│   ├── blueprint/
│   │   ├── types.ts                 # ReleaseRequest, ReleaseState, ReleaseEvent & config types
│   │   ├── router.ts                # Pure classifyRelease, transitionRelease & label projection
│   │   └── validator.ts             # Offline JSON & role-file blueprint validator
│   ├── board/
│   │   ├── types.ts                 # ReleaseBoard, thread, task lease, and SSE event types
│   │   ├── store.ts                 # MemoryBoardStore & SqliteBoardStore (node:sqlite)
│   │   ├── engine.ts                # createReleaseBoard, ClaimedTask leases, release_router
│   │   ├── runner.ts                # runReleaseCycle end-to-end helper
│   │   ├── ui.ts                    # Self-contained accessible Release Web Board HTML/CSS/JS
│   │   └── server.ts                # Node HTTP + REST + SSE server (port 4102)
│   └── verifier/
│       ├── prng.ts                  # Seeded Mulberry32 PRNG
│       ├── laws.ts                  # Declarative LawSuite runner & calibration checker
│       ├── router-laws.ts           # Independent model & laws owning blueprint/router.ts
│       ├── mutator.ts               # TypeScript AST mutant generator
│       └── gaps.ts                  # Isolated mutation-gap runner
├── scripts/
│   ├── check-gaps.mjs               # Runs AST mutation gap check on router.ts (121/121 killed)
│   ├── demo-workflow.mjs            # Zero-disk-artifact minor + hotfix rollback demo
│   └── validate-blueprint.mjs       # Validates blueprint/ config and role files
└── tests/
    ├── blueprint.laws.test.ts       # Executes release behavioral law suite
    ├── blueprint.validation.test.ts # Validates blueprint/blueprint.json and policy checks
    ├── board.integration.test.ts    # Memory/SQLite stores, release_router, leases, HTTP & SSE tests
    └── verifier.test.ts             # Tests PRNG, calibration failures, and gap detection
```

---

## Customize for Your Release Process

1. **Extend stages or freeze policies:** Edit [`blueprint/blueprint.json`](blueprint/blueprint.json), role guides under `blueprint/roles/`, and [`src/blueprint/router.ts`](src/blueprint/router.ts) (keeping only type-only imports in `router.ts`).
2. **Update behavioral laws & calibrations:** Mirror changes in [`src/verifier/router-laws.ts`](src/verifier/router-laws.ts) and add negative calibrations proving invalid promotions or skipped health checks fail.
3. **Wire board hooks:** Update `release_router` or `#audits` triggers in [`src/board/engine.ts`](src/board/engine.ts).
4. **Verify zero gaps:** Run `npm run verify` and confirm `121/121` (or updated mutant total) killed with **0 surviving mutants**.

---

[All Workbench Examples](https://github.com/smithdak/workbench-examples) · [Architectural Comparison](https://github.com/smithdak/workbench-examples/blob/main/docs/COMPARISON.md) · [Core Workbench Starter](https://github.com/smithdak/workbench)
