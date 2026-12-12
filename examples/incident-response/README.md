# incident-response

> Part of [`smithdak/workbench-examples`](https://github.com/smithdak/workbench-examples) · Built on [`smithdak/workbench`](https://github.com/smithdak/workbench) · Default Port: `4101`

A standalone copy-and-go Workbench example modeling **on-call incident response**: severity-driven alert triage (`sev1`–`sev4`), automatic `noise` vs `active` track routing, commander acknowledgement gates, proof-gated mitigation recovery (`90/90` AST mutants killed, `0` surviving), and conditional postmortem signoff.

> **Copy-and-go:** You can copy `examples/incident-response/` out into its own repository and run `npm install && npm run verify` directly with zero external dependencies.

Every incoming alert enters `#alerts`, is classified deterministically by `alert_router` (`classifyAlert`), blocks linked tasks automatically whenever a human gate (`commander_ack`, `all_clear`, `postmortem_signoff`) is open, and cannot propose all-clear until `record_proof` confirms `passed` with `0` surviving mutants. Reopening mitigation from the `all_clear` gate resets proof state back to `not_run`.

---

## How the Three Pillars Fit Together

| Pillar | Location | Role |
| --- | --- | --- |
| **1. Blueprint** | [`blueprint/blueprint.json`](blueprint/blueprint.json), [`src/blueprint/`](src/blueprint/router.ts) | Declarative tracks (`noise`, `active`), stages (`triage -> end` / `investigate -> mitigate -> postmortem -> end`), human gates (`commander_ack`, `all_clear`, `postmortem_signoff`), role guides (`commander`, `responder`, `scribe`), structural validator, and pure deterministic router. |
| **2. Coordination Board** | [`src/board/`](src/board/engine.ts) | Zero-dependency durable store (`node:sqlite` or in-memory), channels (`alerts`, `incidents`, `postmortems`, `proofs`), idempotent posts/replies, `alert_router` watcher, leased `ClaimedTask` queues, REST + SSE server, and interactive Web Board UI. |
| **3. Proof Engine** | [`src/verifier/`](src/verifier/laws.ts) | Deterministic Mulberry32 PRNG, `createIncidentLawSuite` checked against an independent behavioral model, constructed state-reachability checks, negative calibrations, and a TypeScript AST mutation-gap analyzer (`verify:gaps`). |

```text
  New Alert (Web UI / HTTP / Code)
                 │
                 ▼
    [1] Board: #alerts
        - `alert_router` classifies alert via `classifyAlert(severity, customerImpact)`
        - Sets `incident.*` & `proof.*` labels + creates linked task
                 │
       ┌─────────┴──────────────────────┐
       ▼                                ▼
  track: noise                     track: active (sev1/sev2/sev3 or impact)
  (sev4, no customer impact)       (blocks task if gate = commander_ack)
       │                                │
       ▼                                ▼
    triage ──► dismiss_noise ──► end   investigate ─► mitigate ─► [all_clear] ─► postmortem ─► end
       │                                  ▲   │            │           │               │
       └── escalate_incident ─────────────┘   │            ▼           │       [postmortem_signoff]
                                        [commander_ack] [3] Proof Gate │           (if required)
                                         (sev1 / sev2+impact)  │       │
                                              ┌────────────────┴───────┘
                                              ▼
                                    `reopen_mitigation`
                                    returns to `mitigate` & resets proof = not_run
```

---

## Classification & Gate Rules

| Incoming Alert | Initial Track | Initial Stage | Initial Gate | Postmortem Required |
| --- | --- | --- | --- | --- |
| `sev4`, `customerImpact: false` | `noise` | `triage` | `null` | `false` |
| `sev1` (any impact) | `active` | `investigate` | `commander_ack` | `true` |
| `sev2`, `customerImpact: true` | `active` | `investigate` | `commander_ack` | `true` |
| `sev2`, `customerImpact: false` | `active` | `investigate` | `null` | `true` |
| `sev3` or `sev4` w/ `customerImpact: true` | `active` | `investigate` | `null` | `customerImpact` |

- **Proof gate (`propose_all_clear`):** Rejected with `proof_required` unless `proofStatus === 'passed'` and `survivingMutants === 0`.
- **Reopen reset (`reopen_mitigation`):** At the `all_clear` gate, rejecting recovery returns the thread to `mitigate` and clears `proofStatus` to `'not_run'`, forcing fresh verification before another all-clear proposal.
- **Conditional postmortem (`confirm_all_clear`):** Transitions to `postmortem` (and opens a draft thread in `#postmortems`) when `requiresPostmortem` is `true`, or closes directly to `end` when `false`.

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

Or run `npm run serve:incident` from the `workbench-examples` repository root (`board:serve` runs the already-compiled `dist/board/server.js`).

Open `http://127.0.0.1:4101` in your browser to:
- Switch between **#alerts**, **#incidents**, **#postmortems**, and **#proofs** channels
- Click **Seed Demo** (creates a `sev4` noise blip and a `sev1` primary database alert) or submit custom alerts
- Test gate enforcement (`commander_ack`, `propose_all_clear` rejection prior to proof, `reopen_mitigation` proof reset) live over SSE
- Click **Run Proof Check** to execute `createIncidentLawSuite` and record evidence onto the active incident

### Quick REST Check

```bash
# Seed demo alerts and drive the sev1 alert past commander acknowledgement
curl -s -X POST http://127.0.0.1:4101/api/demo/seed
curl -s -X POST http://127.0.0.1:4101/api/threads/demo-sev1-db/events \
  -H "content-type: application/json" \
  -d '{"actor":"commander","event":{"type":"ack_commander"}}'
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
| `verify:gaps` | `node --env-file-if-exists=.env scripts/check-gaps.mjs` | Mutate `src/blueprint/router.ts` AST (`90` mutants) and assert `0` surviving gaps. |
| `workflow:demo` | `node --env-file-if-exists=.env scripts/demo-workflow.mjs` | Run an end-to-end noise + `sev1` incident lifecycle demo asserting 2 gate rejections. |
| `board:start` | `npm run build && npm run board:serve` | Build and launch the local SQLite/in-memory Board HTTP + SSE + UI server on port `4101`. |
| `board:serve` | `node --env-file-if-exists=.env dist/board/server.js` | Launch the pre-built Board HTTP + SSE + UI server. |
| `verify` | *(runs all checks above)* | Single end-to-end verification command. |

---

## Directory Structure

```text
incident-response/
├── .env.example                     # Default PORT=4101, HOST=127.0.0.1, SQLite & seed settings
├── LICENSE                          # MIT License
├── package.json                     # Zero runtime dependencies; TypeScript + Vitest + ESLint
├── blueprint/
│   ├── blueprint.json               # Tracks (noise, active), stages, gates, channels, and policy
│   └── roles/
│       ├── commander.md             # Incident commander acknowledgement & signoff guide
│       ├── responder.md             # On-call triage and mitigation guide
│       └── scribe.md                # Timeline capture and postmortem drafting guide
├── src/
│   ├── index.ts                     # Public library exports
│   ├── blueprint/
│   │   ├── types.ts                 # IncidentAlert, IncidentState, IncidentEvent & config types
│   │   ├── router.ts                # Pure classifyAlert, transitionIncident & label projection
│   │   └── validator.ts             # Offline JSON & role-file blueprint validator
│   ├── board/
│   │   ├── types.ts                 # IncidentBoard, thread, task lease, and SSE event types
│   │   ├── store.ts                 # MemoryBoardStore & SqliteBoardStore (node:sqlite)
│   │   ├── engine.ts                # createIncidentBoard, ClaimedTask leases, alert_router
│   │   ├── runner.ts                # runIncidentCycle end-to-end helper
│   │   ├── ui.ts                    # Self-contained accessible Incident Web Board HTML/CSS/JS
│   │   └── server.ts                # Node HTTP + REST + SSE server (port 4101)
│   └── verifier/
│       ├── prng.ts                  # Seeded Mulberry32 PRNG
│       ├── laws.ts                  # Declarative LawSuite runner & calibration checker
│       ├── router-laws.ts           # Independent model & laws owning blueprint/router.ts
│       ├── mutator.ts               # TypeScript AST mutant generator
│       └── gaps.ts                  # Isolated mutation-gap runner
├── scripts/
│   ├── check-gaps.mjs               # Runs AST mutation gap check on router.ts (90/90 killed)
│   ├── demo-workflow.mjs            # Zero-disk-artifact noise + sev1 end-to-end demo
│   └── validate-blueprint.mjs       # Validates blueprint/ config and role files
└── tests/
    ├── blueprint.laws.test.ts       # Executes incident behavioral law suite
    ├── blueprint.validation.test.ts # Validates blueprint/blueprint.json and policy checks
    ├── board.integration.test.ts    # Memory/SQLite stores, alert_router, leases, HTTP & SSE tests
    └── verifier.test.ts             # Tests PRNG, calibration failures, and gap detection
```

---

## Customize for Your Incident Policy

1. **Adjust severity rules or gates:** Edit [`blueprint/blueprint.json`](blueprint/blueprint.json), role guides under `blueprint/roles/`, and [`src/blueprint/router.ts`](src/blueprint/router.ts) (keeping only type-only imports in `router.ts`).
2. **Update the independent model:** Mirror any new severity, paging, or escalation invariants in [`src/verifier/router-laws.ts`](src/verifier/router-laws.ts) and include a negative calibration that fails when the invariant is broken.
3. **Wire board reactions:** Update `alert_router` or postmortem thread hooks in [`src/board/engine.ts`](src/board/engine.ts).
4. **Verify zero gaps:** Run `npm run verify` and confirm `90/90` (or updated mutant total) killed with **0 surviving mutants**.

---

[All Workbench Examples](https://github.com/smithdak/workbench-examples) · [Architectural Comparison](https://github.com/smithdak/workbench-examples/blob/main/docs/COMPARISON.md) · [Core Workbench Starter](https://github.com/smithdak/workbench)
