# Contributing to `workbench-examples`

Every example under `examples/<name>/` must remain **copy-and-go standalone** and **100% self-owned**.

## Adding a New Example

1. Create `examples/<name>/` with its own `package.json` (`"name": "workbench-example-<name>"`, zero `"dependencies"`).
2. Define `blueprint/blueprint.json` and role markdown files under `blueprint/roles/`.
3. Keep the routing/gate state machine pure in `src/blueprint/router.ts` with type-only imports so `src/verifier/gaps.ts` can transpile and mutate it cleanly in isolation.
4. Provide an independent behavioral model, fixed edge cases, constructed reachability histories, seeded fuzz generator, and negative calibrations in `src/verifier/router-laws.ts`.
5. Build the Coordination Board (`MemoryBoardStore` + `SqliteBoardStore` on `node:sqlite`), REST + SSE server, and accessible Web Board UI under `src/board/`.
6. Run `npm run verify` from the repository root and confirm **0 surviving mutants** and **0 cross-example imports**.
