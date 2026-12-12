# Agent Instructions for `workbench`

This repository is 100% self-owned with zero external platform dependencies.

## Architecture Map
- **`blueprint/` & `src/blueprint/`:** Declarative workflow schema (`blueprint.json`), role guides (`roles/*.md`), validator (`validator.ts`), and pure deterministic state machine (`router.ts`).
- **`src/board/`:** Zero-dependency coordination board (`MemoryBoardStore` and `SqliteBoardStore` on `node:sqlite`), `inbox_router` watcher, leased `ClaimedTask` API, HTTP/SSE server (`server.ts`), and self-contained Web Board UI (`ui.ts`).
- **`src/verifier/`:** Deterministic Mulberry32 PRNG (`prng.ts`), behavioral law suite runner (`laws.ts`), independent router model (`router-laws.ts`), TypeScript AST mutator (`mutator.ts`), and gap checker (`gaps.ts`).

## Working Rules
1. **Law-first changes:** Before modifying `src/blueprint/router.ts`, ensure the expected law, constructed reachability history, and calibration exist in `src/verifier/router-laws.ts`.
2. **Never weaken checks:** Never skip tests, relax assertions, or suppress `verify:gaps` failures. Every AST mutant in owned pure modules must be killed (`0 surviving mutants`).
3. **Safe UI practices:** In `src/board/ui.ts`, build dynamic DOM nodes with `document.createElement` and `textContent`—never `innerHTML` with user-supplied text. Preserve native `<dialog>`, `<label for>`, and `:focus-visible` accessibility patterns.
4. **Verify everything before finishing:** Run `npm run verify` and confirm exit code `0`.
