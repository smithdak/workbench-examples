<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/examples-hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/examples-hero-light.svg">
    <img alt="workbench-examples — Copy-and-Go Standalone Reference Applications for Workbench" src="assets/examples-hero-light.svg" width="100%">
  </picture>
</p>

<p align="center">
  <img alt="examples: 3 standalone" src="assets/badges/examples-3.svg" height="22">
  <img alt="runtime deps: 0" src="assets/badges/zero-deps.svg" height="22">
  <img alt="ast mutants: 303/303 killed" src="assets/badges/zero-mutants.svg" height="22">
  <img alt="isolation: copy-and-go" src="assets/badges/isolated.svg" height="22">
  <img alt="license: MIT" src="assets/badges/license-mit.svg" height="22">
</p>

<p align="center">
  Complete, <strong>100% self-owned, copy-and-go</strong> reference applications built on the
  <a href="https://github.com/smithdak/workbench"><strong>Workbench</strong></a> architecture—uniting a declarative
  <strong>Blueprint</strong>, SQLite/in-memory <strong>Coordination Board with live Web UI</strong>, and a
  <strong>Behavioral Law + AST Mutation Proof Engine</strong> with <strong>zero runtime dependencies</strong>.
</p>

<p align="center">
  <a href="#examples-catalog">Examples Catalog</a> ·
  <a href="#workflow-comparison-matrix">Workflow Matrix</a> ·
  <a href="#60-second-quickstart-all-examples">Quickstart</a> ·
  <a href="#copy-any-example-standalone">Copy Standalone</a> ·
  <a href="docs/COMPARISON.md">Comparison Guide</a> ·
  <a href="https://github.com/smithdak/workbench">Core Starter Repo</a>
</p>

---

> **Looking for the blank starter template?** Start with **[`smithdak/workbench`](https://github.com/smithdak/workbench)** for a clean core repository, or browse the domain-specific implementations below and copy any single `examples/<name>/` folder directly into its own repository.

---

## Examples Catalog

| Example | Domain | Tracks & Stages | Human Gates | Proof Gate | Mutants Killed | Port | Guide |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [`examples/default-blueprint`](examples/default-blueprint/README.md) | Software Delivery | `research` (`research -> end`), `work` (`triage -> spec -> implement -> review -> end`) | `scoping`, `approval`, `handoff` | `finish_implement` requires `passed` + `0` mutants; `revision_needed` resets proof | `92/92` | `4100` | [README](examples/default-blueprint/README.md) |
| [`examples/incident-response`](examples/incident-response/README.md) | On-Call Incidents | `noise` (`triage -> end`), `active` (`investigate -> mitigate -> postmortem -> end`) | `commander_ack`, `all_clear`, `postmortem_signoff` | `propose_all_clear` requires `passed` + `0` mutants; `reopen_mitigation` resets proof | `90/90` | `4101` | [README](examples/incident-response/README.md) |
| [`examples/release-train`](examples/release-train/README.md) | Canary Releases | `standard` (`candidate -> staging -> canary -> prod -> end`), `hotfix` (`candidate -> canary -> prod -> end`) | `hotfix_approval`, `prod_signoff`, `rollback_review` | `start_canary` & `promote_to_prod` require `passed` + `0` mutants + healthy canary | `121/121` | `4102` | [README](examples/release-train/README.md) |

---

## Workflow Comparison Matrix

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/examples-matrix-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/examples-matrix-light.svg">
    <img alt="Workflow Comparison Matrix across default-blueprint, incident-response, and release-train" src="assets/examples-matrix-light.svg" width="100%">
  </picture>
</p>

All three examples share the same zero-dependency architectural kernel—pure state router, `node:sqlite` + in-memory Coordination Board with `ClaimedTask` leases and SSE live UI, and independent behavioral law suite + AST mutation-gap gate—while specializing their tracks, human gates, channels, and proof-reset rules for distinct operational domains. See the [Architectural Comparison Guide](docs/COMPARISON.md) for a deep dive.

---

## 60-Second Quickstart (All Examples)

Requires **Node.js `>=22.18.0`** (provides built-in `node:sqlite`, `node:http`, and `--env-file-if-exists`).

```bash
# 1. Install workspace dev tooling (TypeScript, ESLint, Vitest)
npm install

# 2. Build, typecheck, lint, test, validate blueprints, run AST mutation gap checks (303/303 killed),
#    run workflow demos, and verify self-owned standalone isolation across all 3 examples
npm run verify
```

### Launch Any Live Web Board UI

From the repository root (builds the target workspace automatically before serving):

```bash
# Software delivery board (http://127.0.0.1:4100)
npm run serve:default

# Incident response board (http://127.0.0.1:4101)
npm run serve:incident

# Release train board (http://127.0.0.1:4102)
npm run serve:release
```

Or run `npm run board:start` directly inside any example directory (`examples/default-blueprint`, `examples/incident-response`, or `examples/release-train`).

Inside each live Web UI, click **Seed Demo** to populate realistic threads, open **New Request / New Alert / New Release**, test gate enforcement directly in the right-hand inspector, or click **Run Proof Check** to execute the behavioral law suite over live SSE updates. See [Getting Started](docs/GETTING_STARTED.md) for full `curl` REST/SSE walkthroughs and SQLite inspection commands.

---

## Copy Any Example Standalone

Every folder under `examples/` imports nothing outside its own directory (`npm run check:self-owned` enforces zero cross-example imports and zero forbidden vendor tokens automatically):

### Bash / macOS / Linux

```bash
cp -r examples/incident-response my-incident-workbench
cd my-incident-workbench
npm install
npm run verify
npm run board:start   # builds and serves http://127.0.0.1:4101
```

### PowerShell (Windows)

```powershell
Copy-Item -Recurse examples\incident-response my-incident-workbench
Set-Location my-incident-workbench
npm install
npm run verify
npm run board:start   # builds and serves http://127.0.0.1:4101
```

---

## Root Scripts

| Script | Purpose |
| --- | --- |
| `npm run verify` | Runs `build`, `typecheck`, `lint`, `test`, `blueprint:validate`, `verify:gaps`, `workflow:demo` across all 3 workspaces plus `check:self-owned`. |
| `npm run build` | Compiles `src/` to `dist/` in every example. |
| `npm run typecheck` | Runs strict `tsc --noEmit` across every example. |
| `npm run lint` | Runs ESLint across all TypeScript and `.mjs` files in every example. |
| `npm run test` | Runs Vitest across every example (`23` total tests). |
| `npm run blueprint:validate` | Validates `blueprint/blueprint.json` and `blueprint/roles/*.md` in every example. |
| `npm run verify:gaps` | Runs AST mutation-gap analysis on each example's `src/blueprint/router.ts` (`303/303` mutants killed, `0` surviving). |
| `npm run workflow:demo` | Runs each example's end-to-end in-memory workflow lifecycle demo. |
| `npm run check:self-owned` | Verifies zero forbidden vendor references and zero cross-example imports across the entire repository. |
| `npm run serve:default` | Builds and starts the `default-blueprint` Web Board server on port `4100`. |
| `npm run serve:incident` | Builds and starts the `incident-response` Web Board server on port `4101`. |
| `npm run serve:release` | Builds and starts the `release-train` Web Board server on port `4102`. |

---

## Documentation & Community

- [Getting Started Walkthrough](docs/GETTING_STARTED.md) — End-to-end setup, REST/SSE `curl` commands, and SQLite state inspection
- [Architectural Comparison](docs/COMPARISON.md) — Deep comparison of state models, channels, gates, and proof resets across all 3 examples
- [Core Workbench Repository](https://github.com/smithdak/workbench) — Blank starter template with full core architecture documentation
- [Contributing Guide](CONTRIBUTING.md) — Law-first & standalone-isolation contribution rules
- [Support](SUPPORT.md) — Troubleshooting Node `>=22.18.0`, `node:sqlite`, port conflicts, and `.workbench/` state
- [Security Policy](SECURITY.md) — Supported versions, private disclosure, and local-first threat model
- [Code of Conduct](CODE_OF_CONDUCT.md) — Community standards
- [MIT License](LICENSE)
