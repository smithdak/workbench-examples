# Getting Started with `workbench-examples`

This walkthrough takes you from a fresh clone to running the full verification suite, interacting with any of the three live Coordination Board servers over HTTP and SSE, inspecting SQLite persistence, and copying an example out into its own standalone repository.

---

## 1. Prerequisites

- **Node.js `>=22.18.0`** (provides built-in `node:sqlite`, `node:http`, and `--env-file-if-exists`)
- **npm** (bundled with Node.js)

Verify your Node.js version before starting:

```bash
node -v
```

Zero external runtime dependencies, API keys, or cloud services are required.

---

## 2. Install and Verify Everything

Clone the repository, install workspace dev tooling (`typescript`, `eslint`, `vitest`, `@types/node`), and run the full verification pipeline:

```bash
git clone https://github.com/smithdak/workbench-examples.git
cd workbench-examples
npm install
npm run verify
```

`npm run verify` runs sequentially across all three workspaces (`default-blueprint`, `incident-response`, `release-train`):

1. `npm run build` — compiles `src/` to `dist/`
2. `npm run typecheck` — strict TypeScript checks across `src/`, `tests/`, and `vitest.config.ts`
3. `npm run lint` — ESLint across TypeScript and `.mjs` scripts
4. `npm test` — Vitest integration, law, and verifier suites (`11` + `6` + `6` = `23` tests)
5. `npm run blueprint:validate` — validates `blueprint/blueprint.json` and `blueprint/roles/*.md`
6. `npm run verify:gaps` — runs AST mutation-gap analysis on each `src/blueprint/router.ts` (`92/92`, `90/90`, and `121/121` = `303/303` mutants killed, `0` surviving)
7. `npm run workflow:demo` — executes each domain's in-memory end-to-end cycle and asserts expected gate rejections
8. `npm run check:self-owned` — scans the repository for zero forbidden vendor tokens and zero cross-example imports

---

## 3. Start Any Live Board Server

Each example binds to `127.0.0.1` on its own default port (`4100`, `4101`, `4102`), configurable via `PORT`, `HOST`, `WORKBENCH_STORAGE` (`sqlite` or `memory`), and `WORKBENCH_DATA_DIR`.

From the repository root (builds the target workspace first, then starts the HTTP + SSE server):

```bash
# Software delivery (http://127.0.0.1:4100)
npm run serve:default

# On-call incident response (http://127.0.0.1:4101)
npm run serve:incident

# Progressive canary release train (http://127.0.0.1:4102)
npm run serve:release
```

Or from inside a single example directory (useful after copying it standalone):

```bash
cd examples/incident-response
npm run board:start
```

Press `Ctrl+C` (`SIGINT` or `SIGTERM`) to trigger a clean shutdown that closes active SSE connections and checkpoints the SQLite database.

---

## 4. Interact via REST and SSE

The examples share a consistent HTTP API shape (`GET /health`, `GET /api/snapshot`, `GET /api/events`, `POST /api/threads`, `POST /api/threads/:id/events`, `POST /api/proofs/run`, `POST /api/demo/seed`).

### Health & Seed Demo (`incident-response` on `:4101`)

```bash
# Check server health and storage mode
curl -s http://127.0.0.1:4101/health

# Seed the built-in demo threads (sev4 noise alert + sev1 active incident)
curl -s -X POST http://127.0.0.1:4101/api/demo/seed

# Inspect the full board snapshot and validated blueprint
curl -s http://127.0.0.1:4101/api/snapshot
```

### Drive a Proof-Gated Transition

```bash
# 1. Acknowledge the commander gate on the seeded sev1 incident
curl -s -X POST http://127.0.0.1:4101/api/threads/demo-sev1-db/events \
  -H "content-type: application/json" \
  -d '{"actor":"commander","event":{"type":"ack_commander"}}'

# 2. Enter mitigation stage
curl -s -X POST http://127.0.0.1:4101/api/threads/demo-sev1-db/events \
  -H "content-type: application/json" \
  -d '{"actor":"responder","event":{"type":"begin_mitigation"}}'

# 3. Try proposing all-clear BEFORE proof runs -> rejected with proof_required
curl -s -X POST http://127.0.0.1:4101/api/threads/demo-sev1-db/events \
  -H "content-type: application/json" \
  -d '{"actor":"responder","event":{"type":"propose_all_clear"}}'

# 4. Run the live LawSuite proof check and bind the result to demo-sev1-db
curl -s -X POST http://127.0.0.1:4101/api/proofs/run \
  -H "content-type: application/json" \
  -d '{"threadId":"demo-sev1-db","seed":20261212}'

# 5. Propose all-clear again -> accepted, opening the all_clear human gate
curl -s -X POST http://127.0.0.1:4101/api/threads/demo-sev1-db/events \
  -H "content-type: application/json" \
  -d '{"actor":"responder","event":{"type":"propose_all_clear"}}'
```

### Watch Live SSE Events

```bash
curl -N http://127.0.0.1:4101/api/events
```

---

## 5. Inspect `node:sqlite` State

When `WORKBENCH_STORAGE` is `sqlite` (the default outside tests), the board stores threads, messages, tasks, and events in `.workbench/board.sqlite` inside the running example directory using WAL mode.

You can inspect the persisted tables directly with Node's built-in `node:sqlite` module:

```bash
node --input-type=module -e "
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync('examples/incident-response/.workbench/board.sqlite');
console.log(db.prepare('SELECT id, channel, title FROM threads').all());
console.log(db.prepare('SELECT id, status, block_kind FROM tasks').all());
db.close();
"
```

To reset local state, stop the board server and delete `.workbench/` inside that example directory, or start the server with `WORKBENCH_STORAGE=memory`.

---

## 6. Copy an Example Standalone

Every example under `examples/` is self-contained with its own `package.json`, `tsconfig.json`, `eslint.config.mjs`, `blueprint/`, `src/`, `scripts/`, and `tests/`.

```bash
cp -r examples/release-train my-release-workbench
cd my-release-workbench
npm install
npm run verify
npm run board:start
```

---

## 7. Next Steps

- Compare domain models in [Architectural Comparison](COMPARISON.md)
- Read the individual example guides:
  - [`default-blueprint`](../examples/default-blueprint/README.md)
  - [`incident-response`](../examples/incident-response/README.md)
  - [`release-train`](../examples/release-train/README.md)
- Start from a blank core template at [`smithdak/workbench`](https://github.com/smithdak/workbench)
