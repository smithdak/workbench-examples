# Contributing

`workbench` uses a **law-first** workflow so behavioral guarantees stay explicit and machine-checked.

## Workflow for Adding or Changing Domain Behavior

1. **Start with the law:** Update or add a law in `src/verifier/` describing the behavior and add a calibration that proves your comparison catches a violation of that law.
2. **Keep pure logic isolated:** Put deterministic domain rules in `src/<domain>/` with zero I/O or global mutable state so the mutation-gap checker can run fast, deterministic checks over it.
3. **Update the blueprint if stages or gates change:** Edit [`blueprint/blueprint.json`](blueprint/blueprint.json) and the corresponding role guide under `blueprint/roles/`.
4. **Update board integration if needed:** Wire new labels or events in `src/board/engine.ts` and `src/board/ui.ts`, using safe DOM APIs (`textContent`, `createElement`) in the UI.
5. **Run the full verification gate:**

```bash
npm run verify
```

Every check in `npm run verify` (`build`, `typecheck`, `lint`, `test`, `blueprint:validate`, `verify:gaps`, `workflow:demo`) must exit `0` with **0 surviving mutants**.
