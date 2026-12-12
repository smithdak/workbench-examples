# release-train

A standalone copy-and-go Workbench example modeling **progressive canary release trains**:

- **Blueprint (`blueprint/blueprint.json`):** `standard` track (`candidate -> staging -> canary -> prod -> end`) and `hotfix` track (`candidate -> canary -> prod -> end`), with human gates `hotfix_approval`, `prod_signoff`, and `rollback_review`.
- **Coordination Board (`src/board/`):** Channels `releases`, `rollouts`, `audits`, `proofs`, automatic `release_router` classification, leased `ClaimedTask` queues, SQLite/in-memory storage, SSE live updates, and interactive Web Board UI on port `4102`.
- **Proof Engine (`src/verifier/`):** Independent behavioral model + AST mutation-gap checker proving that neither canary nor prod promotion can bypass proof verification (`passed` + `0` surviving mutants) or healthy canary checks, and any rollback clears proof/canary state.

## Quickstart

```bash
npm install
npm run verify
npm run board:serve   # http://127.0.0.1:4102
```
