# workbench-examples

A collection of complete, **100% self-owned, copy-and-go** example applications built on the **[Workbench](https://github.com/smithdak/workbench)** architecture—uniting a declarative **Blueprint**, a SQLite/in-memory **Coordination Board with live Web UI**, and a **Behavioral Law + AST Mutation Proof Engine** with **zero runtime dependencies**.

Each folder under `examples/` is completely standalone: you can verify everything together from the repository root via npm workspaces, or copy any single folder into its own repository and run `npm install && npm run verify`.

---

## Examples Catalog

| Example | Domain | Tracks & Stages | Human Gates | Proof Gate | Port |
| --- | --- | --- | --- | --- | --- |
| [`examples/default-blueprint`](examples/default-blueprint/README.md) | Software Delivery | `research` (`research -> end`), `work` (`triage -> spec -> implement -> review -> end`) | `scoping`, `approval`, `handoff` | `finish_implement` requires `passed` + `0` mutants; `revision_needed` resets proof | `4100` |
| [`examples/incident-response`](examples/incident-response/README.md) | On-Call Incidents | `noise` (`triage -> end`), `active` (`investigate -> mitigate -> postmortem -> end`) | `commander_ack`, `all_clear`, `postmortem_signoff` | `propose_all_clear` requires `passed` + `0` mutants; `reopen_mitigation` resets proof | `4101` |
| [`examples/release-train`](examples/release-train/README.md) | Canary Releases | `standard` (`candidate -> staging -> canary -> prod -> end`), `hotfix` (`candidate -> canary -> prod -> end`) | `hotfix_approval`, `prod_signoff`, `rollback_review` | `start_canary` & `promote_to_prod` require `passed` + `0` mutants + healthy canary | `4102` |

---

## Quickstart (All Examples)

Requires **Node.js `>=22.18.0`**.

```bash
# 1. Install workspace dev tooling (TypeScript, ESLint, Vitest)
npm install

# 2. Build, typecheck, lint, test, validate blueprints, run AST mutation gap checks,
#    run workflow demos, and verify self-owned isolation across all 3 examples
npm run verify
```

### Launch Any Live Web Board UI

```bash
# Software delivery board (http://127.0.0.1:4100)
npm run serve:default

# Incident response board (http://127.0.0.1:4101)
npm run serve:incident

# Release train board (http://127.0.0.1:4102)
npm run serve:release
```

Inside each UI, click **Seed Demo**, open **New Request / New Alert / New Release**, test gate enforcement directly in the right-hand inspector, or click **Run Proof Check** to execute the live behavioral law suite.

---

## Copy Any Example Standalone

Every example under `examples/` imports nothing outside its own directory (`npm run check:self-owned` enforces this automatically):

```bash
cp -r examples/incident-response my-incident-workbench
cd my-incident-workbench
npm install
npm run verify
```

---

## Root Scripts

| Script | Purpose |
| --- | --- |
| `npm run verify` | Runs `build`, `typecheck`, `lint`, `test`, `blueprint:validate`, `verify:gaps`, `workflow:demo` across all workspaces plus `check:self-owned`. |
| `npm run build` | Compiles `src/` to `dist/` in every example. |
| `npm run test` | Runs Vitest across every example. |
| `npm run verify:gaps` | Runs AST mutation-gap analysis on each example's `src/blueprint/router.ts` (requires `0` surviving mutants). |
| `npm run check:self-owned` | Verifies zero external vendor references and zero cross-example imports. |
| `npm run serve:default` | Starts `default-blueprint` Web Board server on port `4100`. |
| `npm run serve:incident` | Starts `incident-response` Web Board server on port `4101`. |
| `npm run serve:release` | Starts `release-train` Web Board server on port `4102`. |
