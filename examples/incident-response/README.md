# incident-response

A standalone copy-and-go Workbench example modeling **on-call incident response**:

- **Blueprint (`blueprint/blueprint.json`):** `noise` track (`triage -> end` or escalate) and `active` track (`investigate -> mitigate -> postmortem -> end`), with human gates `commander_ack`, `all_clear`, and `postmortem_signoff`.
- **Coordination Board (`src/board/`):** Channels `alerts`, `incidents`, `postmortems`, `proofs`, automatic `alert_router` triage, leased `ClaimedTask` queues, SQLite/in-memory storage, SSE live updates, and interactive Web Board UI on port `4101`.
- **Proof Engine (`src/verifier/`):** Independent behavioral model + AST mutation-gap checker guaranteeing `propose_all_clear` cannot pass without a verified `record_proof` (`passed` + `0` surviving mutants) and `reopen_mitigation` resets proof state.

## Quickstart

```bash
npm install
npm run verify
npm run board:serve   # http://127.0.0.1:4101
```
