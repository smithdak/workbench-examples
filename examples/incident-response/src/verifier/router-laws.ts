import * as defaultRouter from '../blueprint/router.js'
import type {
  IncidentAlert,
  IncidentEvent,
  IncidentEventType,
  IncidentGate,
  IncidentStage,
  IncidentState,
  IncidentTransitionResult,
  ProofStatus,
  Severity,
} from '../blueprint/types.js'
import {
  defineLawSuite,
  failComparison,
  passComparison,
  type LawSuite,
} from './laws.js'

export interface IncidentRouterApi {
  classifyAlert(alert: IncidentAlert): IncidentState
  transitionIncident(
    state: IncidentState,
    event: IncidentEvent,
  ): IncidentTransitionResult
  canCloseIncident(state: IncidentState): boolean
  projectIncidentLabels(state: IncidentState): Record<string, string>
}

export interface IncidentHistory {
  alert: IncidentAlert
  events: IncidentEvent[]
}

export interface IncidentStepObs {
  event: IncidentEvent
  result: IncidentTransitionResult
  canClose: boolean
  labels: Record<string, string>
}

export interface IncidentRunOutput {
  initialState: IncidentState
  initialCanClose: boolean
  initialLabels: Record<string, string>
  steps: IncidentStepObs[]
  syntheticProbes: {
    endNoGate: boolean
    endWithGate: boolean
    nonEndNoGate: boolean
  }
}

function modelInitial(alert: IncidentAlert): IncidentState {
  if (alert.severity === 'sev4' && !alert.customerImpact) {
    return {
      track: 'noise',
      stage: 'triage',
      severity: alert.severity,
      activeGate: null,
      commanderAcked: false,
      requiresPostmortem: false,
      proofStatus: 'not_run',
      survivingMutants: 0,
    }
  }
  const activeGate: IncidentGate | null =
    alert.severity === 'sev1' ||
    (alert.severity === 'sev2' && alert.customerImpact)
      ? 'commander_ack'
      : null
  const requiresPostmortem =
    alert.severity === 'sev1' ||
    alert.severity === 'sev2' ||
    alert.customerImpact
  return {
    track: 'active',
    stage: 'investigate',
    severity: alert.severity,
    activeGate,
    commanderAcked: false,
    requiresPostmortem,
    proofStatus: 'not_run',
    survivingMutants: 0,
  }
}

function modelLabels(state: IncidentState): Record<string, string> {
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

function modelStep(
  state: IncidentState,
  event: IncidentEvent,
): IncidentTransitionResult {
  if (state.stage === 'end') {
    return { accepted: false, reason: 'already_ended', state }
  }
  if (event.type === 'record_proof') {
    const okMutants =
      event.survivingMutants !== undefined &&
      Number.isInteger(event.survivingMutants) &&
      event.survivingMutants >= 0
    if (event.proofStatus === undefined || !okMutants) {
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
    if (
      state.activeGate === 'commander_ack' &&
      event.type === 'ack_commander'
    ) {
      return {
        accepted: true,
        state: { ...state, activeGate: null, commanderAcked: true },
      }
    }
    if (
      state.activeGate === 'all_clear' &&
      event.type === 'confirm_all_clear'
    ) {
      const nextStage: IncidentStage = state.requiresPostmortem
        ? 'postmortem'
        : 'end'
      return {
        accepted: true,
        state: { ...state, activeGate: null, stage: nextStage },
      }
    }
    if (
      state.activeGate === 'all_clear' &&
      event.type === 'reopen_mitigation'
    ) {
      return {
        accepted: true,
        state: {
          ...state,
          activeGate: null,
          stage: 'mitigate',
          proofStatus: 'not_run',
          survivingMutants: 0,
        },
      }
    }
    if (
      state.activeGate === 'postmortem_signoff' &&
      event.type === 'approve_postmortem'
    ) {
      return {
        accepted: true,
        state: { ...state, activeGate: null, stage: 'end' },
      }
    }
    return { accepted: false, reason: 'gate_open', state }
  }

  if (state.stage === 'triage') {
    if (event.type === 'dismiss_noise') {
      return { accepted: true, state: { ...state, stage: 'end' } }
    }
    if (event.type === 'escalate_incident') {
      return {
        accepted: true,
        state: {
          ...state,
          track: 'active',
          stage: 'investigate',
          activeGate: event.requiresCommander === true ? 'commander_ack' : null,
          requiresPostmortem: event.requiresPostmortem === true,
        },
      }
    }
    return { accepted: false, reason: 'invalid_transition', state }
  }
  if (state.stage === 'investigate') {
    if (event.type === 'begin_mitigation') {
      return { accepted: true, state: { ...state, stage: 'mitigate' } }
    }
    return { accepted: false, reason: 'invalid_transition', state }
  }
  if (state.stage === 'mitigate') {
    if (event.type === 'propose_all_clear') {
      if (state.proofStatus !== 'passed' || state.survivingMutants !== 0) {
        return { accepted: false, reason: 'proof_required', state }
      }
      return { accepted: true, state: { ...state, activeGate: 'all_clear' } }
    }
    return { accepted: false, reason: 'invalid_transition', state }
  }
  if (state.stage === 'postmortem') {
    if (event.type === 'submit_postmortem') {
      return {
        accepted: true,
        state: { ...state, activeGate: 'postmortem_signoff' },
      }
    }
    return { accepted: false, reason: 'invalid_transition', state }
  }
  return { accepted: false, reason: 'invalid_transition', state }
}

function stableEquals(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function classifyFailureLaw(
  event: IncidentEvent,
  expected: IncidentTransitionResult,
  observed: IncidentTransitionResult,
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
  if (
    (!expected.accepted && expected.reason === 'proof_required') ||
    (event.type === 'propose_all_clear' &&
      observed.accepted !== expected.accepted)
  ) {
    return 'all-clear-proof-gate'
  }
  if (event.type === 'reopen_mitigation') {
    return 'reopen-resets-proof'
  }
  return 'stage-transitions'
}

export function createIncidentLawSuite(
  impl: IncidentRouterApi = defaultRouter,
): LawSuite<IncidentHistory, IncidentRunOutput> {
  const severities: Severity[] = ['sev1', 'sev2', 'sev3', 'sev4']
  const eventTypes: IncidentEventType[] = [
    'ack_commander',
    'dismiss_noise',
    'escalate_incident',
    'begin_mitigation',
    'record_proof',
    'propose_all_clear',
    'confirm_all_clear',
    'reopen_mitigation',
    'submit_postmortem',
    'approve_postmortem',
  ]
  const proofStatuses: ProofStatus[] = ['not_run', 'passed', 'failed']

  return defineLawSuite<IncidentHistory, IncidentRunOutput>({
    id: 'incident-router-laws',
    owns: ['src/blueprint/router.ts'],
    laws: [
      {
        id: 'initial-classification',
        statement:
          'classifyAlert routes non-customer sev4 alerts to noise/triage and sev1/sev2/sev3/customer-impact alerts to active/investigate with commander_ack and requiresPostmortem per severity.',
      },
      {
        id: 'terminal-immutability',
        statement:
          'Once stage === "end", every event including record_proof rejects with already_ended.',
      },
      {
        id: 'proof-recording',
        statement:
          'record_proof updates proofStatus and survivingMutants only for non-negative integers and defined proofStatus.',
      },
      {
        id: 'gate-lock',
        statement:
          'While activeGate is open, unrelated events reject with gate_open until the matching gate action resolves it.',
      },
      {
        id: 'all-clear-proof-gate',
        statement:
          'propose_all_clear in mitigate succeeds iff proofStatus === "passed" and survivingMutants === 0.',
      },
      {
        id: 'reopen-resets-proof',
        statement:
          'reopen_mitigation from all_clear returns to mitigate and resets proofStatus to not_run and survivingMutants to 0.',
      },
      {
        id: 'stage-transitions',
        statement:
          'Valid stage events advance along the incident graph and invalid ones reject cleanly.',
      },
      {
        id: 'completion-predicate',
        statement:
          'canCloseIncident returns true iff stage === "end" and activeGate === null.',
      },
      {
        id: 'label-projection',
        statement:
          'projectIncidentLabels emits all incident & proof labels and incident.gate iff activeGate !== null.',
      },
    ],
    fixed: [
      {
        name: 'sev4-with-customer-impact-is-active-with-postmortem',
        history: {
          alert: {
            id: 'f-sev4-impact',
            severity: 'sev4',
            title: 'Checkout spike',
            customerImpact: true,
          },
          events: [{ type: 'begin_mitigation' }],
        },
      },
      {
        name: 'sev2-without-customer-impact-skips-commander-ack',
        history: {
          alert: {
            id: 'f-sev2-no-impact',
            severity: 'sev2',
            title: 'Replica lag',
            customerImpact: false,
          },
          events: [{ type: 'begin_mitigation' }],
        },
      },
      {
        name: 'sev2-with-customer-impact-requires-commander-ack',
        history: {
          alert: {
            id: 'f-sev2-impact',
            severity: 'sev2',
            title: 'API 500s',
            customerImpact: true,
          },
          events: [{ type: 'begin_mitigation' }, { type: 'ack_commander' }],
        },
      },
      {
        name: 'sev3-without-impact-skips-postmortem-on-all-clear',
        history: {
          alert: {
            id: 'f-sev3-no-impact',
            severity: 'sev3',
            title: 'Worker queue depth',
            customerImpact: false,
          },
          events: [
            { type: 'begin_mitigation' },
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            { type: 'propose_all_clear' },
            { type: 'confirm_all_clear' },
          ],
        },
      },
    ],
    constructed: [
      {
        name: 'noise-dismissed-and-terminal',
        enters: ['stage:triage', 'stage:end', 'rejected:already_ended'],
        history: {
          alert: {
            id: 'c-noise',
            severity: 'sev4',
            title: 'Transient health probe',
            customerImpact: false,
          },
          events: [
            { type: 'begin_mitigation' }, // invalid_transition in triage
            { type: 'dismiss_noise' },
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
          ],
        },
      },
      {
        name: 'noise-escalated-with-commander-and-postmortem',
        enters: ['stage:triage', 'stage:investigate', 'gate:commander_ack'],
        history: {
          alert: {
            id: 'c-esc-1',
            severity: 'sev4',
            title: 'Odd latency',
            customerImpact: false,
          },
          events: [
            {
              type: 'escalate_incident',
              requiresCommander: true,
              requiresPostmortem: true,
            },
          ],
        },
      },
      {
        name: 'noise-escalated-without-commander',
        enters: ['stage:triage', 'stage:investigate', 'stage:mitigate'],
        history: {
          alert: {
            id: 'c-esc-2',
            severity: 'sev4',
            title: 'Cron drift',
            customerImpact: false,
          },
          events: [
            {
              type: 'escalate_incident',
              requiresCommander: false,
              requiresPostmortem: false,
            },
            { type: 'begin_mitigation' },
          ],
        },
      },
      {
        name: 'sev1-full-lifecycle-with-reopen-and-postmortem',
        enters: [
          'gate:commander_ack',
          'stage:mitigate',
          'rejected:proof_required',
          'rejected:invalid_event',
          'gate:all_clear',
          'stage:postmortem',
          'gate:postmortem_signoff',
          'stage:end',
        ],
        history: {
          alert: {
            id: 'c-sev1',
            severity: 'sev1',
            title: 'Primary database unreachable',
            customerImpact: true,
          },
          events: [
            { type: 'begin_mitigation' }, // blocked by commander_ack
            { type: 'ack_commander' },
            { type: 'propose_all_clear' }, // invalid_transition in investigate
            { type: 'begin_mitigation' },
            { type: 'propose_all_clear' }, // proof_required (not_run)
            { type: 'record_proof', proofStatus: 'passed' }, // missing mutants
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 1.5 }, // non-int
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: -1 }, // negative
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 1 }, // >0
            { type: 'propose_all_clear' }, // proof_required (1 mutant)
            { type: 'record_proof', proofStatus: 'failed', survivingMutants: 0 },
            { type: 'propose_all_clear' }, // proof_required (failed)
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            { type: 'propose_all_clear' },
            { type: 'approve_postmortem' }, // gate_open (all_clear)
            { type: 'reopen_mitigation' },
            { type: 'propose_all_clear' }, // proof reset!
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            { type: 'propose_all_clear' },
            { type: 'confirm_all_clear' },
            { type: 'begin_mitigation' }, // invalid_transition in postmortem
            { type: 'submit_postmortem' },
            { type: 'ack_commander' }, // gate_open (postmortem_signoff)
            { type: 'approve_postmortem' },
          ],
        },
      },
    ],
    calibrations: [
      {
        name: 'wrong-sev4-track',
        law: 'initial-classification',
        history: {
          alert: {
            id: 'cal-1',
            severity: 'sev4',
            title: 'Minor probe blip',
            customerImpact: false,
          },
          events: [],
        },
        corrupt(obs) {
          obs.initialState.track = 'active'
          return obs
        },
      },
      {
        name: 'bypass-all-clear-proof-gate',
        law: 'all-clear-proof-gate',
        history: {
          alert: {
            id: 'cal-2',
            severity: 'sev3',
            title: 'Queue backup',
            customerImpact: false,
          },
          events: [{ type: 'begin_mitigation' }, { type: 'propose_all_clear' }],
        },
        corrupt(obs) {
          const step = obs.steps[1]
          if (step) {
            step.result = {
              accepted: true,
              state: { ...step.result.state, activeGate: 'all_clear' },
            }
          }
          return obs
        },
      },
      {
        name: 'bypass-commander-ack-lock',
        law: 'gate-lock',
        history: {
          alert: {
            id: 'cal-3',
            severity: 'sev1',
            title: 'Auth outage',
            customerImpact: true,
          },
          events: [{ type: 'begin_mitigation' }],
        },
        corrupt(obs) {
          const step = obs.steps[0]
          if (step) {
            step.result = {
              accepted: true,
              state: { ...step.result.state, stage: 'mitigate' },
            }
          }
          return obs
        },
      },
      {
        name: 'miss-reopen-proof-reset',
        law: 'reopen-resets-proof',
        history: {
          alert: {
            id: 'cal-4',
            severity: 'sev3',
            title: 'Cache stampede',
            customerImpact: false,
          },
          events: [
            { type: 'begin_mitigation' },
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            { type: 'propose_all_clear' },
            { type: 'reopen_mitigation' },
          ],
        },
        corrupt(obs) {
          const step = obs.steps[3]
          if (step) {
            step.result = {
              accepted: true,
              state: { ...step.result.state, proofStatus: 'passed' },
            }
          }
          return obs
        },
      },
      {
        name: 'close-with-open-gate',
        law: 'completion-predicate',
        history: {
          alert: {
            id: 'cal-5',
            severity: 'sev4',
            title: 'Noise alert',
            customerImpact: false,
          },
          events: [{ type: 'dismiss_noise' }],
        },
        corrupt(obs) {
          obs.syntheticProbes.endWithGate = true
          return obs
        },
      },
    ],
    generate(rng) {
      const alert: IncidentAlert = {
        id: `alert-${rng.int(1, 99999)}`,
        severity: rng.pick(severities),
        title: 'Generated incident alert',
        customerImpact: rng.bool(0.5),
      }
      const events = rng.array<IncidentEvent>(() => {
        const type = rng.pick(eventTypes)
        if (type === 'record_proof') {
          const mutants = rng.pick([undefined, -1, 0, 1, 2, 1.5])
          return {
            type,
            ...(rng.bool(0.85) ? { proofStatus: rng.pick(proofStatuses) } : {}),
            ...(mutants !== undefined ? { survivingMutants: mutants } : {}),
          }
        }
        return {
          type,
          requiresCommander: rng.bool(0.5),
          requiresPostmortem: rng.bool(0.5),
        }
      }, 1, 12)
      return { alert, events }
    },
    run(history) {
      const states: string[] = []
      const initialState = impl.classifyAlert(history.alert)
      states.push(`stage:${initialState.stage}`)
      if (initialState.activeGate) {
        states.push(`gate:${initialState.activeGate}`)
      }

      let current = initialState
      const steps: IncidentStepObs[] = []
      for (const event of history.events) {
        const result = impl.transitionIncident(current, event)
        current = result.state
        states.push(`stage:${current.stage}`)
        if (current.activeGate) {
          states.push(`gate:${current.activeGate}`)
        }
        if (!result.accepted) {
          states.push(`rejected:${result.reason}`)
        }
        steps.push({
          event,
          result,
          canClose: impl.canCloseIncident(current),
          labels: impl.projectIncidentLabels(current),
        })
      }

      const probeBase: IncidentState = {
        track: 'active',
        stage: 'end',
        severity: 'sev2',
        activeGate: null,
        commanderAcked: true,
        requiresPostmortem: true,
        proofStatus: 'passed',
        survivingMutants: 0,
      }

      return {
        states,
        output: {
          initialState,
          initialCanClose: impl.canCloseIncident(initialState),
          initialLabels: impl.projectIncidentLabels(initialState),
          steps,
          syntheticProbes: {
            endNoGate: impl.canCloseIncident(probeBase),
            endWithGate: impl.canCloseIncident({
              ...probeBase,
              activeGate: 'all_clear',
            }),
            nonEndNoGate: impl.canCloseIncident({
              ...probeBase,
              stage: 'mitigate',
            }),
          },
        },
      }
    },
    model(history) {
      const initialState = modelInitial(history.alert)
      let current = initialState
      const steps: IncidentStepObs[] = []
      for (const event of history.events) {
        const result = modelStep(current, event)
        current = result.state
        steps.push({
          event,
          result,
          canClose: current.stage === 'end' && current.activeGate === null,
          labels: modelLabels(current),
        })
      }
      return {
        initialState,
        initialCanClose:
          initialState.stage === 'end' && initialState.activeGate === null,
        initialLabels: modelLabels(initialState),
        steps,
        syntheticProbes: {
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
          'classifyAlert returned unexpected initial state',
          { observed: observed.initialState, expected: expected.initialState },
        )
      }
      if (observed.initialCanClose !== expected.initialCanClose) {
        return failComparison(
          'completion-predicate',
          'canCloseIncident mismatch on initial state',
        )
      }
      if (!stableEquals(observed.initialLabels, expected.initialLabels)) {
        return failComparison(
          'label-projection',
          'projectIncidentLabels mismatch on initial state',
        )
      }
      if (!stableEquals(observed.syntheticProbes, expected.syntheticProbes)) {
        return failComparison(
          'completion-predicate',
          'canCloseIncident failed boundary probes',
          observed.syntheticProbes,
        )
      }
      for (let i = 0; i < expected.steps.length; i += 1) {
        const exp = expected.steps[i]!
        const obs = observed.steps[i]!
        if (!stableEquals(obs.result, exp.result)) {
          return failComparison(
            classifyFailureLaw(exp.event, exp.result, obs.result),
            `Step ${i} (${exp.event.type}) mismatch`,
            { observed: obs.result, expected: exp.result },
          )
        }
        if (obs.canClose !== exp.canClose) {
          return failComparison(
            'completion-predicate',
            `canCloseIncident mismatch at step ${i}`,
          )
        }
        if (!stableEquals(obs.labels, exp.labels)) {
          return failComparison(
            'label-projection',
            `projectIncidentLabels mismatch at step ${i}`,
          )
        }
      }
      return passComparison()
    },
  })
}
