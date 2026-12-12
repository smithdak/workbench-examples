import type {
  ReleaseEvent,
  ReleaseGate,
  ReleaseKind,
  ReleaseRejectionReason,
  ReleaseRequest,
  ReleaseState,
  ReleaseTrack,
  ReleaseTransitionResult,
} from './types.js'

function createInitialState(
  track: ReleaseTrack,
  kind: ReleaseKind,
  activeGate: ReleaseGate | null,
  requiresFreezeSignoff: boolean,
): ReleaseState {
  return {
    track,
    stage: 'candidate',
    kind,
    activeGate,
    requiresFreezeSignoff,
    canaryHealthy: false,
    outcome: 'in_progress',
    proofStatus: 'not_run',
    survivingMutants: 0,
  }
}

function accept(state: ReleaseState): ReleaseTransitionResult {
  return { accepted: true, state }
}

function reject(
  reason: ReleaseRejectionReason,
  state: ReleaseState,
): ReleaseTransitionResult {
  return { accepted: false, reason, state }
}

export function classifyRelease(req: ReleaseRequest): ReleaseState {
  if (req.kind === 'hotfix') {
    return createInitialState(
      'hotfix',
      req.kind,
      'hotfix_approval',
      req.duringFreeze,
    )
  }
  return createInitialState(
    'standard',
    req.kind,
    null,
    req.kind === 'major' || req.duringFreeze,
  )
}

export function transitionRelease(
  state: ReleaseState,
  event: ReleaseEvent,
): ReleaseTransitionResult {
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
    if (
      state.activeGate === 'hotfix_approval' &&
      event.type === 'approve_hotfix'
    ) {
      return accept({ ...state, activeGate: null })
    }
    if (state.activeGate === 'prod_signoff' && event.type === 'approve_prod') {
      return accept({
        ...state,
        activeGate: null,
        stage: 'prod',
        outcome: 'shipped',
      })
    }
    if (
      state.activeGate === 'prod_signoff' &&
      event.type === 'trigger_rollback'
    ) {
      return accept({
        ...state,
        activeGate: 'rollback_review',
        canaryHealthy: false,
        proofStatus: 'not_run',
        survivingMutants: 0,
      })
    }
    if (
      state.activeGate === 'rollback_review' &&
      event.type === 'confirm_rollback'
    ) {
      return accept({
        ...state,
        activeGate: null,
        stage: 'end',
        outcome: 'rolled_back',
      })
    }
    return reject('gate_open', state)
  }

  switch (state.stage) {
    case 'candidate': {
      if (state.track === 'standard' && event.type === 'deploy_staging') {
        return accept({ ...state, stage: 'staging' })
      }
      if (state.track === 'hotfix' && event.type === 'start_canary') {
        if (state.proofStatus !== 'passed' || state.survivingMutants !== 0) {
          return reject('proof_required', state)
        }
        return accept({ ...state, stage: 'canary', canaryHealthy: false })
      }
      return reject('invalid_transition', state)
    }
    case 'staging': {
      if (event.type === 'start_canary') {
        if (state.proofStatus !== 'passed' || state.survivingMutants !== 0) {
          return reject('proof_required', state)
        }
        return accept({ ...state, stage: 'canary', canaryHealthy: false })
      }
      if (event.type === 'trigger_rollback') {
        return accept({
          ...state,
          activeGate: 'rollback_review',
          proofStatus: 'not_run',
          survivingMutants: 0,
        })
      }
      return reject('invalid_transition', state)
    }
    case 'canary': {
      if (event.type === 'record_canary_health') {
        if (event.canaryHealthy === undefined) {
          return reject('invalid_event', state)
        }
        if (!event.canaryHealthy) {
          return accept({
            ...state,
            activeGate: 'rollback_review',
            canaryHealthy: false,
            proofStatus: 'not_run',
            survivingMutants: 0,
          })
        }
        return accept({ ...state, canaryHealthy: true })
      }
      if (event.type === 'promote_to_prod') {
        if (state.proofStatus !== 'passed' || state.survivingMutants !== 0) {
          return reject('proof_required', state)
        }
        if (!state.canaryHealthy) {
          return reject('canary_unhealthy', state)
        }
        if (state.requiresFreezeSignoff) {
          return accept({ ...state, activeGate: 'prod_signoff' })
        }
        return accept({ ...state, stage: 'prod', outcome: 'shipped' })
      }
      return reject('invalid_transition', state)
    }
    case 'prod': {
      if (event.type === 'finalize_release') {
        return accept({ ...state, stage: 'end', outcome: 'shipped' })
      }
      if (event.type === 'trigger_rollback') {
        return accept({
          ...state,
          activeGate: 'rollback_review',
          canaryHealthy: false,
          proofStatus: 'not_run',
          survivingMutants: 0,
        })
      }
      return reject('invalid_transition', state)
    }
  }
}

export function canCompleteRelease(state: ReleaseState): boolean {
  return state.stage === 'end' && state.activeGate === null
}

export function projectReleaseLabels(
  state: ReleaseState,
): Record<string, string> {
  const labels: Record<string, string> = {
    'release.track': state.track,
    'release.stage': state.stage,
    'release.kind': state.kind,
    'release.outcome': state.outcome,
    'release.canary_healthy': String(state.canaryHealthy),
    'release.freeze_signoff': String(state.requiresFreezeSignoff),
    'proof.status': state.proofStatus,
    'proof.mutants': String(state.survivingMutants),
  }
  if (state.activeGate !== null) {
    labels['release.gate'] = state.activeGate
  }
  return labels
}
