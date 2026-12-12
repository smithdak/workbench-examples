# Architectural Comparison

All three applications in `workbench-examples` are built on the same self-owned **[Workbench](https://github.com/smithdak/workbench)** triad—declarative **Blueprint**, durable **Coordination Board**, and **Behavioral Law + AST Mutation Proof Engine**—with **zero runtime dependencies**. Each example tailors the state machine, board channels, human gates, and proof-reset rules to a distinct operational domain.

---

## Side-by-Side Overview

| Dimension | `default-blueprint` | `incident-response` | `release-train` |
| --- | --- | --- | --- |
| **Domain** | Software delivery | On-call incident response | Progressive canary release trains |
| **Default Port** | `4100` | `4101` | `4102` |
| **Channels** | `inbox`, `research`, `work`, `proofs` | `alerts`, `incidents`, `postmortems`, `proofs` | `releases`, `rollouts`, `audits`, `proofs` |
| **Auto-Router Watcher** | `inbox_router` on `#inbox` | `alert_router` on `#alerts` | `release_router` on `#releases` |
| **Roles** | `coordinator`, `builder`, `researcher` | `commander`, `responder`, `scribe` | `release-manager`, `deployer`, `qa-auditor` |
| **Tracks** | `research`, `work` | `noise`, `active` | `standard`, `hotfix` |
| **Human Gates** | `scoping`, `approval`, `handoff` | `commander_ack`, `all_clear`, `postmortem_signoff` | `hotfix_approval`, `prod_signoff`, `rollback_review` |
| **Proof-Gated Transition** | `finish_implement` (`implement -> review`) | `propose_all_clear` (`mitigate -> all_clear` gate) | `start_canary` (`candidate`/`staging -> canary`) and `promote_to_prod` (`canary -> prod` / `prod_signoff`) |
| **Additional Guard** | Spec approval when `spec` stage runs | `requiresPostmortem` routes `all_clear` to `postmortem` or `end` | `canaryHealthy === true` required by `promote_to_prod`; `requiresFreezeSignoff` opens `prod_signoff` |
| **Proof Reset Trigger** | `review_verdict: revision_needed` returns to `implement` and resets proof | `reopen_mitigation` from `all_clear` returns to `mitigate` and resets proof | `trigger_rollback` or unhealthy `record_canary_health(false)` opens `rollback_review`, clears `canaryHealthy`, and resets proof |
| **Mutants Killed (`router.ts`)** | `92 / 92` (`0` surviving) | `90 / 90` (`0` surviving) | `121 / 121` (`0` surviving) |
| **Vitest Tests** | `11` | `6` | `6` |

---

## State & Classification Models

### 1. `default-blueprint` (`classifyRequest`, `transitionState`)
- **Intake labels:** `request.kind` (`question | bug | feature | review`), `request.needs_spec`, `request.has_open_scoping`, `request.pr`.
- **Routing logic:**
  - `question` without an existing PR enters `research` (`research` stage).
  - `review` with an existing PR jumps directly to `work` (`review` stage).
  - `feature` with `needsSpec: true` enters `work` at `spec`; other work enters `triage`.
  - `hasOpenScoping: true` opens the `scoping` gate immediately, blocking the linked task until `resolve_scoping` arrives.
- **Proof & revision loop:** `finish_implement` rejects with `proof_required` unless `proofStatus === 'passed'` and `survivingMutants === 0`. If review returns `revision_needed`, the thread returns to `implement` and resets `proofStatus` to `'not_run'`, forcing re-verification before the next review.

### 2. `incident-response` (`classifyAlert`, `transitionIncident`)
- **Intake labels:** `alert.severity` (`sev1 | sev2 | sev3 | sev4`), `alert.customer_impact`.
- **Routing logic:**
  - `sev4` with `customerImpact: false` enters `noise` (`triage` stage), where `responder` can either `dismiss_noise` to `end` or `escalate_incident` to `active`.
  - `sev1` enters `active` (`investigate` stage) with `commander_ack` open and `requiresPostmortem: true`.
  - `sev2` opens `commander_ack` when `customerImpact: true` and always sets `requiresPostmortem: true`.
  - `sev3` (and `sev4` with impact) enters `active` (`investigate`) with `requiresPostmortem` equal to `customerImpact`.
- **Proof & reopen loop:** `propose_all_clear` rejects with `proof_required` until recovery proof is recorded (`passed`, `0` mutants). At the `all_clear` gate, `reopen_mitigation` returns the incident to `mitigate` and clears `proofStatus` back to `'not_run'`; `confirm_all_clear` transitions to `postmortem` (posting a draft thread in `#postmortems`) or directly to `end` when `requiresPostmortem` is `false`.

### 3. `release-train` (`classifyRelease`, `transitionRelease`)
- **Intake labels:** `release.kind` (`minor | major | hotfix`), `release.version`, `release.during_freeze`.
- **Routing logic:**
  - `hotfix` enters the `hotfix` track at `candidate` with `hotfix_approval` immediately open, bypassing `staging` once approved and proven.
  - `minor` and `major` enter the `standard` track (`candidate -> staging -> canary -> prod -> end`).
  - `requiresFreezeSignoff` is `true` for `major` releases or any release created while `duringFreeze === true`.
- **Multi-stage proof + health + rollback:**
  - Entering `canary` (`start_canary`) requires `proofStatus === 'passed'` and `survivingMutants === 0`.
  - Promoting to production (`promote_to_prod`) requires **both** valid proof **and** `canaryHealthy === true` (`canary_unhealthy` rejection otherwise).
  - If `requiresFreezeSignoff` is `true`, `promote_to_prod` opens the `prod_signoff` gate instead of advancing directly to `prod`.
  - Any `trigger_rollback` (or `record_canary_health` with `canaryHealthy: false`) opens `rollback_review`, clears `canaryHealthy`, and resets `proofStatus` to `'not_run'`; `confirm_rollback` closes with `outcome: 'rolled_back'` and records an audit thread in `#audits`.

---

## Coordination Board & Task Lease Mechanics

All three boards implement `MemoryBoardStore` and `SqliteBoardStore` (`node:sqlite` in WAL mode) with identical lease semantics (`claimTask`, `renew`, `release`, `block`, `complete`, `fail`):

- When a router watcher creates a thread with an immediately open gate, it immediately claims `task-<threadId>` and blocks it: `scoping` in `default-blueprint` blocks with `{ kind: 'needs_input' }`, while `commander_ack` in `incident-response` and `hotfix_approval` in `release-train` block with `{ kind: 'awaiting_approval' }`.
- Whenever an event leaves `activeGate !== null`, the linked task is blocked (`needs_input` for `scoping`, `awaiting_approval` for `approval`, `handoff`, and all `incident-response` / `release-train` gates); clearing the gate unblocks the task back to `ready`.
- Reaching terminal `end` unblocks any blocked task and completes it cleanly.
- `default-blueprint` additionally exposes full task REST endpoints (`/api/tasks`, `/api/tasks/:id/{claim,release,block,unblock,complete,fail}`), `/api/blueprint`, `/api/threads`, `/api/threads/:id/replies`, and `/api/threads/:id`, whereas `incident-response` and `release-train` focus their HTTP handlers on `/health`, `/api/snapshot`, `/api/events`, `/api/threads`, `/api/threads/:id/events`, `/api/proofs/run`, and `/api/demo/seed`.

---

## Choosing a Starting Point

| If you are building… | Start from… | Why |
| --- | --- | --- |
| A general coding/review agent workflow or full task-lease REST server | [`examples/default-blueprint`](../examples/default-blueprint/README.md) or [`smithdak/workbench`](https://github.com/smithdak/workbench) | Includes full `/api/tasks/*` REST endpoints, `research`/`work` split, and spec/review loops. |
| An alert triage, operational remediation, or escalation workflow | [`examples/incident-response`](../examples/incident-response/README.md) | Models severity-based classification, noise dismissal/escalation, commander signoff, and conditional postmortem routing. |
| A progressive rollout, release gate, or safety-interlocked deployment pipeline | [`examples/release-train`](../examples/release-train/README.md) | Models dual-condition promotion gates (proof + live health signal), freeze signoffs, and terminal outcome auditing (`shipped` vs `rolled_back`). |
