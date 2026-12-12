import * as defaultRouter from '../blueprint/router.js'
import type {
  GateKind,
  ProofStatus,
  RequestKind,
  ReviewVerdict,
  Stage,
  TransitionEvent,
  TransitionEventType,
  TransitionResult,
  WorkRequest,
  WorkState,
} from '../blueprint/types.js'
import {
  defineLawSuite,
  failComparison,
  passComparison,
  type LawSuite,
} from './laws.js'

export interface RouterApi {
  classifyRequest(request: WorkRequest): WorkState
  transitionState(state: WorkState, event: TransitionEvent): TransitionResult
  canComplete(state: WorkState): boolean
  projectLabels(state: WorkState): Record<string, string>
}

export interface RouterHistory {
  request: WorkRequest
  events: TransitionEvent[]
}

export interface StepObservation {
  event: TransitionEvent
  result: TransitionResult
  canComplete: boolean
  labels: Record<string, string>
}

export interface RouterRunOutput {
  initialState: WorkState
  initialCanComplete: boolean
  initialLabels: Record<string, string>
  steps: StepObservation[]
  syntheticProbeCompletes: {
    endNoGate: boolean
    endWithGate: boolean
    nonEndNoGate: boolean
  }
}

function modelInitial(request: WorkRequest): WorkState {
  if (request.kind === 'question' && request.existingPrNumber === undefined) {
    return {
      track: 'research',
      stage: 'research',
      activeGate: null,
      specApproved: false,
      reviewVerdict: 'pending',
      proofStatus: 'not_run',
      survivingMutants: 0,
    }
  }
  if (request.kind === 'review' && request.existingPrNumber !== undefined) {
    return {
      track: 'work',
      stage: 'review',
      activeGate: null,
      specApproved: false,
      reviewVerdict: 'pending',
      proofStatus: 'not_run',
      survivingMutants: 0,
    }
  }
  const activeGate: GateKind | null = request.hasOpenScoping ? 'scoping' : null
  const stage: Stage =
    request.kind === 'feature' && request.needsSpec ? 'spec' : 'triage'
  return {
    track: 'work',
    stage,
    activeGate,
    specApproved: false,
    reviewVerdict: 'pending',
    proofStatus: 'not_run',
    survivingMutants: 0,
  }
}

function modelLabels(state: WorkState): Record<string, string> {
  const labels: Record<string, string> = {
    'workflow.track': state.track,
    'workflow.stage': state.stage,
    'proof.status': state.proofStatus,
    'proof.mutants': String(state.survivingMutants),
  }
  if (state.activeGate !== null) {
    labels['workflow.gate'] = state.activeGate
  }
  return labels
}

function modelCanComplete(state: WorkState): boolean {
  return state.stage === 'end' && state.activeGate === null
}

function modelStep(state: WorkState, event: TransitionEvent): TransitionResult {
  if (state.stage === 'end') {
    return { accepted: false, reason: 'already_ended', state }
  }

  if (event.type === 'record_proof') {
    const validMutants =
      event.survivingMutants !== undefined &&
      Number.isInteger(event.survivingMutants) &&
      event.survivingMutants >= 0
    if (event.proofStatus === undefined || !validMutants) {
      return { accepted: false, reason: 'invalid_event', state }
    }
    return {
      accepted: true,
      state: {
        ...state,
        proofStatus: event.proofStatus,
        survivingMutants: event.survivingMutants as number,
      },
    }
  }

  if (state.activeGate !== null) {
    if (state.activeGate === 'scoping' && event.type === 'resolve_scoping') {
      return { accepted: true, state: { ...state, activeGate: null } }
    }
    if (state.activeGate === 'approval' && event.type === 'approve_spec') {
      return {
        accepted: true,
        state: {
          ...state,
          activeGate: null,
          specApproved: true,
          stage: 'implement',
        },
      }
    }
    if (
      state.activeGate === 'handoff' &&
      (event.type === 'human_merge' || event.type === 'human_close')
    ) {
      return {
        accepted: true,
        state: {
          ...state,
          activeGate: null,
          stage: 'end',
        },
      }
    }
    return { accepted: false, reason: 'gate_open', state }
  }

  if (state.stage === 'research') {
    if (event.type === 'escalate_to_work') {
      return {
        accepted: true,
        state: {
          ...state,
          track: 'work',
          stage: event.needsSpec ? 'spec' : 'triage',
        },
      }
    }
    if (event.type === 'resolve_research') {
      return { accepted: true, state: { ...state, stage: 'end' } }
    }
    return { accepted: false, reason: 'invalid_transition', state }
  }

  if (state.stage === 'triage') {
    if (event.type === 'triage_complete') {
      return {
        accepted: true,
        state: { ...state, stage: event.needsSpec ? 'spec' : 'implement' },
      }
    }
    return { accepted: false, reason: 'invalid_transition', state }
  }

  if (state.stage === 'spec') {
    if (event.type === 'submit_spec') {
      return { accepted: true, state: { ...state, activeGate: 'approval' } }
    }
    return { accepted: false, reason: 'invalid_transition', state }
  }

  if (state.stage === 'implement') {
    if (event.type === 'finish_implement') {
      if (state.proofStatus !== 'passed' || state.survivingMutants !== 0) {
        return { accepted: false, reason: 'proof_required', state }
      }
      return {
        accepted: true,
        state: {
          ...state,
          stage: 'review',
          activeGate: event.skipReview ? 'handoff' : null,
          reviewVerdict: 'pending',
        },
      }
    }
    return { accepted: false, reason: 'invalid_transition', state }
  }

  if (state.stage === 'review') {
    if (event.type === 'review_verdict') {
      if (event.reviewVerdict === undefined) {
        return { accepted: false, reason: 'invalid_event', state }
      }
      if (event.reviewVerdict === 'revision_needed') {
        return {
          accepted: true,
          state: {
            ...state,
            stage: 'implement',
            proofStatus: 'not_run',
            survivingMutants: 0,
            reviewVerdict: 'revision_needed',
          },
        }
      }
      return {
        accepted: true,
        state: {
          ...state,
          activeGate: 'handoff',
          reviewVerdict: event.reviewVerdict,
        },
      }
    }
    return { accepted: false, reason: 'invalid_transition', state }
  }

  return { accepted: false, reason: 'invalid_transition', state }
}

function stableEquals(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function classifyStepFailureLaw(
  event: TransitionEvent,
  expected: TransitionResult,
  observed: TransitionResult,
): string {
  if (!expected.accepted && expected.reason === 'already_ended') {
    return 'terminal-immutability'
  }
  if (event.type === 'record_proof') {
    return 'proof-recording'
  }
  if (!expected.accepted && expected.reason === 'gate_open') {
    return 'gate-lock'
  }
  if (!expected.accepted && expected.reason === 'proof_required') {
    return 'proof-gate'
  }
  if (
    event.type === 'finish_implement' &&
    (!observed.accepted || observed.state.stage !== expected.state.stage)
  ) {
    return 'proof-gate'
  }
  if (
    event.type === 'review_verdict' &&
    event.reviewVerdict === 'revision_needed'
  ) {
    return 'review-revision-reset'
  }
  return 'stage-transitions'
}

export function createRouterLawSuite(
  impl: RouterApi = defaultRouter,
): LawSuite<RouterHistory, RouterRunOutput> {
  const allEventTypes: TransitionEventType[] = [
    'resolve_scoping',
    'escalate_to_work',
    'resolve_research',
    'triage_complete',
    'submit_spec',
    'approve_spec',
    'record_proof',
    'finish_implement',
    'review_verdict',
    'human_merge',
    'human_close',
  ]
  const requestKinds: RequestKind[] = ['question', 'bug', 'feature', 'review']
  const proofStatuses: ProofStatus[] = ['not_run', 'passed', 'failed']
  const verdicts: Exclude<ReviewVerdict, 'pending'>[] = [
    'approved',
    'revision_needed',
    'changes_waived',
  ]

  return defineLawSuite<RouterHistory, RouterRunOutput>({
    id: 'blueprint-router-laws',
    owns: ['src/blueprint/router.ts'],
    laws: [
      {
        id: 'initial-classification',
        statement:
          'For every WorkRequest, classifyRequest maps unattached questions to research, PR-backed reviews to review, spec features to spec, and all else to triage, opening scoping iff hasOpenScoping is true.',
      },
      {
        id: 'terminal-immutability',
        statement:
          'For every state with stage === "end", every event including record_proof is rejected with reason "already_ended".',
      },
      {
        id: 'proof-recording',
        statement:
          'For every non-end state, record_proof updates proofStatus and survivingMutants only when proofStatus is set and survivingMutants is a non-negative integer.',
      },
      {
        id: 'gate-lock',
        statement:
          'For every state with an open gate, unrelated transitions are rejected with "gate_open" until the matching gate resolution event arrives.',
      },
      {
        id: 'proof-gate',
        statement:
          'For every state in implement, finish_implement succeeds iff proofStatus === "passed" and survivingMutants === 0.',
      },
      {
        id: 'review-revision-reset',
        statement:
          'For every revision_needed verdict in review, stage returns to implement and proofStatus/survivingMutants reset to not_run/0.',
      },
      {
        id: 'stage-transitions',
        statement:
          'For every stage and event, valid transitions advance per blueprint topology and invalid events reject without mutating state.',
      },
      {
        id: 'completion-predicate',
        statement:
          'For every state, canComplete returns true iff stage === "end" and activeGate === null.',
      },
      {
        id: 'label-projection',
        statement:
          'For every state, projectLabels emits workflow.track, workflow.stage, proof.status, proof.mutants, and workflow.gate iff activeGate !== null.',
      },
    ],
    fixed: [
      {
        name: 'question-with-pr-is-not-research',
        history: {
          request: {
            id: 'f-1',
            kind: 'question',
            title: 'Check PR?',
            needsSpec: false,
            hasOpenScoping: false,
            existingPrNumber: 42,
          },
          events: [{ type: 'triage_complete', needsSpec: false }],
        },
      },
      {
        name: 'review-without-pr-starts-at-triage',
        history: {
          request: {
            id: 'f-2',
            kind: 'review',
            title: 'Review request',
            needsSpec: false,
            hasOpenScoping: false,
          },
          events: [{ type: 'triage_complete', needsSpec: false }],
        },
      },
      {
        name: 'bug-with-needs-spec-starts-at-triage',
        history: {
          request: {
            id: 'f-3',
            kind: 'bug',
            title: 'Fix bug',
            needsSpec: true,
            hasOpenScoping: false,
          },
          events: [{ type: 'triage_complete', needsSpec: true }],
        },
      },
      {
        name: 'feature-no-spec-starts-at-triage',
        history: {
          request: {
            id: 'f-4',
            kind: 'feature',
            title: 'Small feature',
            needsSpec: false,
            hasOpenScoping: false,
          },
          events: [{ type: 'triage_complete', needsSpec: false }],
        },
      },
    ],
    constructed: [
      {
        name: 'research-resolved',
        enters: ['stage:research', 'stage:end'],
        history: {
          request: {
            id: 'c-1',
            kind: 'question',
            title: 'How does store work?',
            needsSpec: false,
            hasOpenScoping: false,
          },
          events: [
            { type: 'triage_complete' },
            { type: 'resolve_research' },
            {
              type: 'record_proof',
              proofStatus: 'passed',
              survivingMutants: 0,
            },
          ],
        },
      },
      {
        name: 'research-escalated-spec-and-triage',
        enters: ['stage:research', 'stage:spec', 'gate:approval'],
        history: {
          request: {
            id: 'c-2',
            kind: 'question',
            title: 'Should we add SSE?',
            needsSpec: false,
            hasOpenScoping: false,
          },
          events: [
            { type: 'escalate_to_work', needsSpec: true },
            { type: 'submit_spec' },
          ],
        },
      },
      {
        name: 'research-escalated-triage',
        enters: ['stage:research', 'stage:triage'],
        history: {
          request: {
            id: 'c-2b',
            kind: 'question',
            title: 'Should we fix null row?',
            needsSpec: false,
            hasOpenScoping: false,
          },
          events: [{ type: 'escalate_to_work', needsSpec: false }],
        },
      },
      {
        name: 'scoping-gate-and-spec-approval',
        enters: ['gate:scoping', 'stage:spec', 'gate:approval', 'stage:implement'],
        history: {
          request: {
            id: 'c-3',
            kind: 'feature',
            title: 'Build board UI',
            needsSpec: true,
            hasOpenScoping: true,
          },
          events: [
            { type: 'submit_spec' }, // blocked by scoping
            { type: 'resolve_scoping' },
            { type: 'submit_spec' },
            { type: 'finish_implement' }, // blocked by approval
            { type: 'approve_spec' },
          ],
        },
      },
      {
        name: 'proof-gate-and-invalid-proof-events',
        enters: ['stage:implement', 'rejected:proof_required', 'rejected:invalid_event'],
        history: {
          request: {
            id: 'c-4',
            kind: 'bug',
            title: 'Guard proof gate',
            needsSpec: false,
            hasOpenScoping: false,
          },
          events: [
            { type: 'triage_complete', needsSpec: false },
            { type: 'finish_implement' }, // not_run
            { type: 'record_proof', proofStatus: 'passed' }, // missing mutants
            {
              type: 'record_proof',
              proofStatus: 'passed',
              survivingMutants: 1.5,
            }, // non-int
            {
              type: 'record_proof',
              proofStatus: 'passed',
              survivingMutants: -1,
            }, // negative
            {
              type: 'record_proof',
              proofStatus: 'passed',
              survivingMutants: 1,
            }, // non-zero mutants
            { type: 'finish_implement' }, // blocked: 1 mutant
            {
              type: 'record_proof',
              proofStatus: 'failed',
              survivingMutants: 0,
            },
            { type: 'finish_implement' }, // blocked: failed
          ],
        },
      },
      {
        name: 'review-revision-loop-and-merge',
        enters: [
          'stage:review',
          'verdict:revision_needed',
          'gate:handoff',
          'stage:end',
        ],
        history: {
          request: {
            id: 'c-5',
            kind: 'review',
            title: 'Review PR 12',
            needsSpec: false,
            hasOpenScoping: false,
            existingPrNumber: 12,
          },
          events: [
            { type: 'review_verdict' }, // invalid_event
            { type: 'finish_implement' }, // invalid_transition in review
            { type: 'review_verdict', reviewVerdict: 'revision_needed' },
            { type: 'finish_implement' }, // proof reset so must reject!
            {
              type: 'record_proof',
              proofStatus: 'passed',
              survivingMutants: 0,
            },
            { type: 'finish_implement', skipReview: false },
            { type: 'review_verdict', reviewVerdict: 'approved' },
            { type: 'approve_spec' }, // blocked by handoff
            { type: 'human_merge' },
          ],
        },
      },
      {
        name: 'skip-review-and-human-close',
        enters: ['stage:implement', 'gate:handoff', 'stage:end'],
        history: {
          request: {
            id: 'c-6',
            kind: 'bug',
            title: 'Quick hotfix',
            needsSpec: false,
            hasOpenScoping: false,
          },
          events: [
            { type: 'triage_complete', needsSpec: false },
            {
              type: 'record_proof',
              proofStatus: 'passed',
              survivingMutants: 0,
            },
            { type: 'finish_implement', skipReview: true },
            { type: 'human_close' },
            { type: 'human_merge' }, // already_ended
          ],
        },
      },
    ],
    calibrations: [
      {
        name: 'wrong-initial-track',
        law: 'initial-classification',
        history: {
          request: {
            id: 'cal-1',
            kind: 'question',
            title: 'Where is router?',
            needsSpec: false,
            hasOpenScoping: false,
          },
          events: [],
        },
        corrupt(observed) {
          observed.initialState.track = 'work'
          return observed
        },
      },
      {
        name: 'bypass-proof-gate',
        law: 'proof-gate',
        history: {
          request: {
            id: 'cal-2',
            kind: 'bug',
            title: 'Attempt unverified finish',
            needsSpec: false,
            hasOpenScoping: false,
          },
          events: [
            { type: 'triage_complete', needsSpec: false },
            { type: 'finish_implement' },
          ],
        },
        corrupt(observed) {
          const last = observed.steps[1]
          if (last) {
            last.result = {
              accepted: true,
              state: { ...last.result.state, stage: 'review' },
            }
          }
          return observed
        },
      },
      {
        name: 'bypass-gate-lock',
        law: 'gate-lock',
        history: {
          request: {
            id: 'cal-3',
            kind: 'feature',
            title: 'Gate lock check',
            needsSpec: true,
            hasOpenScoping: true,
          },
          events: [{ type: 'submit_spec' }],
        },
        corrupt(observed) {
          const step = observed.steps[0]
          if (step) {
            step.result = {
              accepted: true,
              state: { ...step.result.state, activeGate: 'approval' },
            }
          }
          return observed
        },
      },
      {
        name: 'miss-revision-proof-reset',
        law: 'review-revision-reset',
        history: {
          request: {
            id: 'cal-4',
            kind: 'bug',
            title: 'Revision reset check',
            needsSpec: false,
            hasOpenScoping: false,
          },
          events: [
            { type: 'triage_complete', needsSpec: false },
            {
              type: 'record_proof',
              proofStatus: 'passed',
              survivingMutants: 0,
            },
            { type: 'finish_implement' },
            { type: 'review_verdict', reviewVerdict: 'revision_needed' },
          ],
        },
        corrupt(observed) {
          const step = observed.steps[3]
          if (step) {
            step.result = {
              accepted: true,
              state: { ...step.result.state, proofStatus: 'passed' },
            }
          }
          return observed
        },
      },
      {
        name: 'complete-with-open-gate',
        law: 'completion-predicate',
        history: {
          request: {
            id: 'cal-5',
            kind: 'question',
            title: 'Completion check',
            needsSpec: false,
            hasOpenScoping: false,
          },
          events: [{ type: 'resolve_research' }],
        },
        corrupt(observed) {
          observed.syntheticProbeCompletes.endWithGate = true
          return observed
        },
      },
    ],
    generate(rng) {
      const kind = rng.pick(requestKinds)
      const hasPr = rng.bool(0.3)
      const request: WorkRequest = {
        id: `gen-${rng.int(1, 99999)}`,
        kind,
        title: `Generated ${kind}`,
        needsSpec: rng.bool(0.5),
        hasOpenScoping: rng.bool(0.35),
        ...(hasPr ? { existingPrNumber: rng.int(1, 500) } : {}),
      }

      const events = rng.array<TransitionEvent>(() => {
        const type = rng.pick(allEventTypes)
        if (type === 'record_proof') {
          const mutantChoices = [undefined, -1, 0, 1, 2, 1.5]
          const mutants = rng.pick(mutantChoices)
          return {
            type,
            ...(rng.bool(0.85) ? { proofStatus: rng.pick(proofStatuses) } : {}),
            ...(mutants !== undefined ? { survivingMutants: mutants } : {}),
          }
        }
        if (type === 'review_verdict') {
          return {
            type,
            ...(rng.bool(0.85) ? { reviewVerdict: rng.pick(verdicts) } : {}),
          }
        }
        return {
          type,
          needsSpec: rng.bool(0.5),
          skipReview: rng.bool(0.3),
        }
      }, 1, 14)

      return { request, events }
    },
    run(history) {
      const states: string[] = []
      const initialState = impl.classifyRequest(history.request)
      states.push(`stage:${initialState.stage}`)
      if (initialState.activeGate) {
        states.push(`gate:${initialState.activeGate}`)
      }

      let current = initialState
      const steps: StepObservation[] = []
      for (const event of history.events) {
        const result = impl.transitionState(current, event)
        current = result.state
        states.push(`stage:${current.stage}`)
        if (current.activeGate) {
          states.push(`gate:${current.activeGate}`)
        }
        if (!result.accepted) {
          states.push(`rejected:${result.reason}`)
        }
        if (current.reviewVerdict !== 'pending') {
          states.push(`verdict:${current.reviewVerdict}`)
        }
        steps.push({
          event,
          result,
          canComplete: impl.canComplete(current),
          labels: impl.projectLabels(current),
        })
      }

      const baseProbe: WorkState = {
        track: 'work',
        stage: 'end',
        activeGate: null,
        specApproved: true,
        reviewVerdict: 'approved',
        proofStatus: 'passed',
        survivingMutants: 0,
      }

      return {
        states,
        output: {
          initialState,
          initialCanComplete: impl.canComplete(initialState),
          initialLabels: impl.projectLabels(initialState),
          steps,
          syntheticProbeCompletes: {
            endNoGate: impl.canComplete(baseProbe),
            endWithGate: impl.canComplete({
              ...baseProbe,
              activeGate: 'handoff',
            }),
            nonEndNoGate: impl.canComplete({
              ...baseProbe,
              stage: 'review',
            }),
          },
        },
      }
    },
    model(history) {
      const initialState = modelInitial(history.request)
      let current = initialState
      const steps: StepObservation[] = []
      for (const event of history.events) {
        const result = modelStep(current, event)
        current = result.state
        steps.push({
          event,
          result,
          canComplete: modelCanComplete(current),
          labels: modelLabels(current),
        })
      }

      return {
        initialState,
        initialCanComplete: modelCanComplete(initialState),
        initialLabels: modelLabels(initialState),
        steps,
        syntheticProbeCompletes: {
          endNoGate: true,
          endWithGate: false,
          nonEndNoGate: false,
        },
      }
    },
    compare(observed, expected) {
      if (!stableEquals(observed.initialState, expected.initialState)) {
        return failComparison(
          'initial-classification',
          'classifyRequest returned unexpected initial state',
          { observed: observed.initialState, expected: expected.initialState },
        )
      }
      if (observed.initialCanComplete !== expected.initialCanComplete) {
        return failComparison(
          'completion-predicate',
          'canComplete mismatch on initial state',
          {
            observed: observed.initialCanComplete,
            expected: expected.initialCanComplete,
          },
        )
      }
      if (!stableEquals(observed.initialLabels, expected.initialLabels)) {
        return failComparison(
          'label-projection',
          'projectLabels mismatch on initial state',
          {
            observed: observed.initialLabels,
            expected: expected.initialLabels,
          },
        )
      }
      if (!stableEquals(observed.syntheticProbeCompletes, expected.syntheticProbeCompletes)) {
        return failComparison(
          'completion-predicate',
          'canComplete failed synthetic gate/stage boundary probe',
          {
            observed: observed.syntheticProbeCompletes,
            expected: expected.syntheticProbeCompletes,
          },
        )
      }

      if (observed.steps.length !== expected.steps.length) {
        return failComparison(
          'stage-transitions',
          'Observed step count mismatch',
          {
            observed: observed.steps.length,
            expected: expected.steps.length,
          },
        )
      }

      for (let i = 0; i < expected.steps.length; i += 1) {
        const exp = expected.steps[i]!
        const obs = observed.steps[i]!

        if (!stableEquals(obs.result, exp.result)) {
          const law = classifyStepFailureLaw(exp.event, exp.result, obs.result)
          return failComparison(law, `Step ${i} (${exp.event.type}) mismatch`, {
            step: i,
            event: exp.event,
            observed: obs.result,
            expected: exp.result,
          })
        }
        if (obs.canComplete !== exp.canComplete) {
          return failComparison(
            'completion-predicate',
            `canComplete mismatch at step ${i}`,
            { observed: obs.canComplete, expected: exp.canComplete },
          )
        }
        if (!stableEquals(obs.labels, exp.labels)) {
          return failComparison(
            'label-projection',
            `projectLabels mismatch at step ${i}`,
            { observed: obs.labels, expected: exp.labels },
          )
        }
      }

      return passComparison()
    },
  })
}
