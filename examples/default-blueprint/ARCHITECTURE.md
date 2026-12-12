# Architecture

`workbench` follows a **Functional Core / Imperative Shell** layout across three self-owned subsystems:

1. **Blueprint (`blueprint/` + `src/blueprint/`):** Pure workflow state machine and declarative schema.
2. **Board (`src/board/`):** Persistent coordination engine, task lease manager, HTTP/SSE server, and Web UI.
3. **Proof Engine (`src/verifier/`):** Independent model verification and TypeScript AST mutation-gap checker.

---

## 1. Blueprint State Machine (`src/blueprint/router.ts`)

`router.ts` is pure, deterministic, and side-effect free so the Proof Engine can execute hundreds of seeded histories and AST mutations in milliseconds.

### Core Invariants
1. **Terminal Immutability:** Once `stage === 'end'`, every event (including `record_proof`) is rejected with `'already_ended'`.
2. **Proof Recording:** `record_proof` is accepted in any non-`end` stage (even while a gate is open) iff `proofStatus` is defined and `survivingMutants` is a non-negative integer (`'invalid_event'` otherwise).
3. **Gate Lock:** While `activeGate !== null`, unrelated transitions are rejected with `'gate_open'` until the matching gate event clears it:
   - `scoping` -> `resolve_scoping`
   - `approval` -> `approve_spec` (sets `specApproved: true` and enters `implement`)
   - `handoff` -> `human_merge` or `human_close` (moves to `end`)
4. **Proof Gate:** `finish_implement` in `implement` rejects with `'proof_required'` unless `proofStatus === 'passed' && survivingMutants === 0`.
5. **Review Revision Reset:** `review_verdict: 'revision_needed'` moves back to `implement` and resets `proofStatus: 'not_run'` and `survivingMutants: 0` so revised code must be re-verified.

---

## 2. Coordination Board (`src/board/`)

### Storage Backends (`src/board/store.ts`)
- **`MemoryBoardStore`:** Zero-disk `Map` and `Array` store used automatically in tests (`NODE_ENV=test` / `VITEST`) and `scripts/demo-workflow.mjs`.
- **`SqliteBoardStore`:** Built directly on Node's `node:sqlite` (`DatabaseSync`) with WAL mode in `.workbench/board.sqlite` (configurable via `WORKBENCH_DATA_DIR`).

### Channels & Idempotency
- **`inbox`:** Entry point for new requests. The built-in `inbox_router` watcher listens for `thread.created` on `inbox`, runs `classifyRequest`, writes `workflow.*` / `proof.*` labels, posts an audit reply (`route-<threadId>`), and creates a linked task (`task-<threadId>`) in `research` or `work`.
- **`research` / `work`:** Execution channels holding leased `BoardTask` records.
- **`proofs`:** Audit channel recording proof runs and verification evidence.

Every `postThread`, `reply`, and `createTask` call accepts an optional deterministic `id`; duplicate `id`s return `{ created: false }` without duplicating records or re-firing watchers.

### Task Leases (`ClaimedTask`)
`board.claimTask(taskId, workerId, leaseMs)` assigns a unique `leaseToken` and expiration timestamp, returning a lease handle:
- `renew(leaseMs)` — extends lease expiration
- `release()` — returns task to `ready`
- `block(reason, { kind })` — pauses task as `blocked` (`needs_input` or `awaiting_approval`)
- `complete(result)` — marks task `completed`
- `fail(reason)` — marks task `failed`

Stale lease handles throw immediately if another worker reclaimed or released the task.

### HTTP, REST & SSE API (`src/board/server.ts`)
- `GET /` — Interactive Web Board UI ([`src/board/ui.ts`](src/board/ui.ts))
- `GET /health` — Server status and item counts
- `GET /api/snapshot` — Full board state + blueprint validation status
- `GET /api/blueprint` — Blueprint config + validation result
- `GET /api/threads`, `POST /api/threads`, `GET /api/threads/:id`
- `POST /api/threads/:id/replies`, `POST /api/threads/:id/events`
- `GET /api/tasks`, `POST /api/tasks`, `POST /api/tasks/:id/{claim,release,block,unblock,complete,fail}`
- `POST /api/proofs/run` — Executes `createRouterLawSuite`, updates board proof summary, and posts evidence
- `POST /api/demo/seed` — Seeds sample `research` and `work` threads idempotently
- `GET /api/events` — Server-Sent Events (`text/event-stream`) broadcasting live mutations

---

## 3. Proof Engine (`src/verifier/`)

- **`prng.ts`:** Mulberry32 deterministic PRNG (`createRng(seed)`).
- **`laws.ts`:** Runs four layers of verification for any `LawSuite`:
  1. `fixed` edge-case histories
  2. `constructed` histories asserting exact state reachability (`enters`)
  3. Seeded `generate` histories compared against an independent `model`
  4. `calibrations` proving corrupted outputs fail under the exact named law
- **`mutator.ts` & `gaps.ts`:** Parses target TypeScript files via the TypeScript Compiler API, generates syntactic AST mutants (`===`/`!==`, `<`/`<=`, `>`/`>=`, `&&`/`||`, boolean flips, `!` removal, `0`/`1` boundary flips, `if` condition forcing), transpiles each mutant into an isolated temp directory, and fails `verify:gaps` if any mutant survives the law suite.
