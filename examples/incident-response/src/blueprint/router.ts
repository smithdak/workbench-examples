import type {
  IncidentAlert,
  IncidentEvent,
  IncidentGate,
  IncidentRejectionReason,
  IncidentStage,
  IncidentState,
  IncidentTrack,
  IncidentTransitionResult,
  Severity,
} from './types.js'

function createInitialState(
  track: IncidentTrack,
  stage: IncidentStage,
  severity: Severity,
  activeGate: IncidentGate | null,
  requiresPostmortem: boolean,
): IncidentState {
  return {
    track,
    stage,
    severity,
    activeGate,
    commanderAcked: false,
    requiresPostmortem,
    proofStatus: 'not_run',
    survivingMutants: 0,
  }
}

function accept(state: IncidentState): IncidentTransitionResult {
  return { accepted: true, state }
}

function reject(
  reason: IncidentRejectionReason,
  state: IncidentState,
): IncidentTransitionResult {
  return { accepted: false, reason, state }
}

export function classifyAlert(alert: IncidentAlert): IncidentState {
  if (alert.severity === 'sev4' && !alert.customerImpact) {
    return createInitialState('noise', 'triage', alert.severity, null, false)
  }
  if (alert.severity === 'sev1') {
    return createInitialState(
      'active',
      'investigate',
      alert.severity,
      'commander_ack',
      true,
    )
  }
  if (alert.severity === 'sev2') {
    return createInitialState(
      'active',
      'investigate',
      alert.severity,
      alert.customerImpact ? 'commander_ack' : null,
      true,
    )
  }
  return createInitialState(
    'active',
    'investigate',
    alert.severity,
    null,
    alert.customerImpact,
  )
}

export function transitionIncident(
  state: IncidentState,
  event: IncidentEvent,
): IncidentTransitionResult {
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
      state.activeGate === 'commander_ack' &&
      event.type === 'ack_commander'
    ) {
      return accept({
        ...state,
        activeGate: null,
        commanderAcked: true,
      })
    }
    if (
      state.activeGate === 'all_clear' &&
      event.type === 'confirm_all_clear'
    ) {
      return accept({
        ...state,
        activeGate: null,
        stage: state.requiresPostmortem ? 'postmortem' : 'end',
      })
    }
    if (
      state.activeGate === 'all_clear' &&
      event.type === 'reopen_mitigation'
    ) {
      return accept({
        ...state,
        activeGate: null,
        stage: 'mitigate',
        proofStatus: 'not_run',
        survivingMutants: 0,
      })
    }
    if (
      state.activeGate === 'postmortem_signoff' &&
      event.type === 'approve_postmortem'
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
    case 'triage': {
      if (event.type === 'dismiss_noise') {
        return accept({ ...state, stage: 'end' })
      }
      if (event.type === 'escalate_incident') {
        return accept({
          ...state,
          track: 'active',
          stage: 'investigate',
          activeGate: event.requiresCommander === true ? 'commander_ack' : null,
          requiresPostmortem: event.requiresPostmortem === true,
        })
      }
      return reject('invalid_transition', state)
    }
    case 'investigate': {
      if (event.type === 'begin_mitigation') {
        return accept({ ...state, stage: 'mitigate' })
      }
      return reject('invalid_transition', state)
    }
    case 'mitigate': {
      if (event.type === 'propose_all_clear') {
        if (state.proofStatus !== 'passed' || state.survivingMutants !== 0) {
          return reject('proof_required', state)
        }
        return accept({ ...state, activeGate: 'all_clear' })
      }
      return reject('invalid_transition', state)
    }
    case 'postmortem': {
      if (event.type === 'submit_postmortem') {
        return accept({ ...state, activeGate: 'postmortem_signoff' })
      }
      return reject('invalid_transition', state)
    }
  }
}

export function canCloseIncident(state: IncidentState): boolean {
  return state.stage === 'end' && state.activeGate === null
}

export function projectIncidentLabels(
  state: IncidentState,
): Record<string, string> {
  const labels: Record<string, string> = {
    'incident.track': state.track,
    'incident.stage': state.stage,
    'incident.severity': state.severity,
    'incident.postmortem_required': String(state.requiresPostmortem),
    'proof.status': state.proofStatus,
    'proof.mutants': String(state.survivingMutants),
  }
  if (state.activeGate !== null) {
    labels['incident.gate'] = state.activeGate
  }
  return labels
}
