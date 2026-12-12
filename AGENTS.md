# Agent Instructions for `workbench-examples`

This repository hosts standalone, zero-runtime-dependency examples for [Workbench](https://github.com/smithdak/workbench).

## Non-Negotiable Rules
1. **Standalone isolation:** Never import files across `examples/*` or from outside an example's directory. Each example must work if copied out on its own.
2. **Law-first changes:** Any change to an example's `src/blueprint/router.ts` must preserve or strengthen its independent model, laws, and calibrations in `src/verifier/router-laws.ts` with `0` surviving AST mutants.
3. **Safe Web UI:** Build dynamic DOM elements with `document.createElement` and `textContent` only—never `innerHTML` with user-supplied text. Preserve native `<dialog>`, `<label for>`, and `:focus-visible` accessibility.
4. **Full verification:** Run `npm run verify` from the repository root after edits and confirm exit code `0`.
