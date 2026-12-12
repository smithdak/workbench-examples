import type {
  GateKind,
  RejectionReason,
  Stage,
  Track,
  TransitionEvent,
  TransitionResult,
  WorkRequest,
  WorkState,
} from './types.js'

function createInitialState(
  track: Track,
  stage: Stage,
  activeGate: GateKind | null,
): WorkState {
  return {
    track,
    stage,
    activeGate,
    specApproved: false,
    reviewVerdict: 'pending',
    proofStatus: 'not_run',
    survivingMutants: 0,
  }
}

function accept(state: WorkState): TransitionResult {
  return { accepted: true, state }
}

function reject(reason: RejectionReason, state: WorkState): TransitionResult {
  return { accepted: false, reason, state }
}

export function classifyRequest(request: WorkRequest): WorkState {
  if (request.kind === 'question' && request.existingPrNumber === undefined) {
    return createInitialState('research', 'research', null)
  }
  if (request.kind === 'review' && request.existingPrNumber !== undefined) {
    return createInitialState('work', 'review', null)
  }
  const gate: GateKind | null = request.hasOpenScoping ? 'scoping' : null
  if (request.kind === 'feature' && request.needsSpec) {
    return createInitialState('work', 'spec', gate)
  }
  return createInitialState('work', 'triage', gate)
}

export function transitionState(
  state: WorkState,
  event: TransitionEvent,
): TransitionResult {
  if (state.stage === 'end') {
    return reject('already_ended', state)
  }

  if (event.type === 'record_proof') {
    if (
      event.proofStatus === undefined ||
      event.survivingMutants === undefined ||
      !Number.isInteger(event.survivingMutants) ||
      event.survivingMutants < 0
    ) {
      return reject('invalid_event', state)
    }
    return accept({
      ...state,
      proofStatus: event.proofStatus,
      survivingMutants: event.survivingMutants,
    })
  }

  if (state.activeGate !== null) {
    if (state.activeGate === 'scoping' && event.type === 'resolve_scoping') {
      return accept({ ...state, activeGate: null })
    }
    if (state.activeGate === 'approval' && event.type === 'approve_spec') {
      return accept({
        ...state,
        activeGate: null,
        specApproved: true,
        stage: 'implement',
      })
    }
    if (
      state.activeGate === 'handoff' &&
      (event.type === 'human_merge' || event.type === 'human_close')
    ) {
      return accept({
        ...state,
        activeGate: null,
        stage: 'end',
      })
    }
    return reject('gate_open', state)
  }

  switch (state.stage) {
    case 'research': {
      if (event.type === 'escalate_to_work') {
        return accept({
          ...state,
          track: 'work',
          stage: event.needsSpec ? 'spec' : 'triage',
        })
      }
      if (event.type === 'resolve_research') {
        return accept({ ...state, stage: 'end' })
      }
      return reject('invalid_transition', state)
    }
    case 'triage': {
      if (event.type === 'triage_complete') {
        return accept({
          ...state,
          stage: event.needsSpec ? 'spec' : 'implement',
        })
      }
      return reject('invalid_transition', state)
    }
    case 'spec': {
      if (event.type === 'submit_spec') {
        return accept({ ...state, activeGate: 'approval' })
      }
      return reject('invalid_transition', state)
    }
    case 'implement': {
      if (event.type === 'finish_implement') {
        if (state.proofStatus !== 'passed' || state.survivingMutants !== 0) {
          return reject('proof_required', state)
        }
        return accept({
          ...state,
          stage: 'review',
          activeGate: event.skipReview ? 'handoff' : null,
          reviewVerdict: 'pending',
        })
      }
      return reject('invalid_transition', state)
    }
    case 'review': {
      if (event.type === 'review_verdict') {
        if (event.reviewVerdict === undefined) {
          return reject('invalid_event', state)
        }
        if (event.reviewVerdict === 'revision_needed') {
          return accept({
            ...state,
            stage: 'implement',
            proofStatus: 'not_run',
            survivingMutants: 0,
            reviewVerdict: 'revision_needed',
          })
        }
        return accept({
          ...state,
          activeGate: 'handoff',
          reviewVerdict: event.reviewVerdict,
        })
      }
      return reject('invalid_transition', state)
    }
  }
}

export function canComplete(state: WorkState): boolean {
  return state.stage === 'end' && state.activeGate === null
}

export function projectLabels(state: WorkState): Record<string, string> {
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
