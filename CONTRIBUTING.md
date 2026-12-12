# Contributing to `workbench-examples`

Thank you for helping improve `workbench-examples`. Every example under `examples/<name>/` must remain **copy-and-go standalone** and **100% self-owned**.

---

## Prerequisites

- **Node.js `>=22.18.0`** (provides built-in `node:sqlite`, `node:http`, and `--env-file-if-exists`)
- **npm**

---

## Local Setup

```bash
git clone https://github.com/smithdak/workbench-examples.git
cd workbench-examples
npm install
npm run verify
```

`npm run verify` runs `build`, `typecheck`, `lint`, `test`, `blueprint:validate`, `verify:gaps`, and `workflow:demo` across all three workspaces plus `npm run check:self-owned`.

---

## Law-First & Standalone-Isolation Workflow

1. **Preserve standalone copy-and-go isolation:** Files inside `examples/<name>/` must never import from another example or escape the example directory via relative paths (enforced by `scripts/check-self-owned.mjs`). Likewise, `examples/*/README.md` must never use `../` or `../../` links escaping the example root—use full HTTPS GitHub URLs (`https://github.com/smithdak/workbench-examples` and `https://github.com/smithdak/workbench`) instead.
2. **Start with the behavioral law:** Update or add a law in `examples/<name>/src/verifier/router-laws.ts` describing the expected invariant, accompanied by a negative calibration proving the law detects a deliberate violation.
3. **Keep pure domain logic isolated:** Put deterministic routing and gate logic in `src/blueprint/router.ts` using type-only imports (`import type ...`) with zero I/O or timers so `src/verifier/gaps.ts` can transpile and mutate it cleanly in isolation.
4. **Update blueprint & role guides:** Keep `blueprint/blueprint.json` and `blueprint/roles/*.md` synchronized with any stage, gate, or channel changes, and verify via `npm run blueprint:validate`.
5. **Use safe DOM & zero runtime deps:** In `src/board/ui.ts`, use safe DOM APIs (`createElement`, `textContent`) rather than unsanitized HTML injection. Never add `"dependencies"` to any `package.json`, and store any documentation visuals in-repo under root `assets/`.
6. **Confirm 0 surviving mutants:** Run `npm run verify` and ensure `92/92`, `90/90`, and `121/121` (`303/303` total, or updated totals after intentional additions) are killed with **0 surviving gaps**.

---

## Adding a New Example

1. Create `examples/<name>/` with its own `package.json` (`"name": "workbench-example-<name>"`, zero `"dependencies"`), `tsconfig.json`, `tsconfig.build.json`, `eslint.config.mjs`, `vitest.config.ts`, `LICENSE`, and `.env.example`.
2. Define `blueprint/blueprint.json` and role markdown files under `blueprint/roles/`.
3. Implement pure state classification/transition logic in `src/blueprint/router.ts`, independent laws + calibrations in `src/verifier/router-laws.ts`, and the Coordination Board + Web UI + server (`board:start` and `board:serve`) under `src/board/`.
4. Write a domain-tailored `examples/<name>/README.md` with zero escaping relative links.
5. Add a root `serve:<name>` convenience script if appropriate and update `README.md` and `docs/COMPARISON.md`.

---

## Pull Request Checklist

- [ ] `npm run verify` passes cleanly from the repository root (`0` surviving mutants, `0` lint/type/test errors).
- [ ] Zero forbidden vendor references and zero cross-example imports (`npm run check:self-owned` passes).
- [ ] Zero runtime `"dependencies"` added to any `package.json`.
- [ ] Zero external badge/image URLs added to docs, templates, or SVGs.
- [ ] UI changes use safe DOM APIs (`textContent`, `createElement`).
- [ ] All Markdown links and `#heading-anchor` targets resolve.

---

By participating in this project, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md).
