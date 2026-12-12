import * as defaultRouter from '../blueprint/router.js'
import type {
  ProofStatus,
  ReleaseEvent,
  ReleaseEventType,
  ReleaseKind,
  ReleaseRequest,
  ReleaseState,
  ReleaseTransitionResult,
} from '../blueprint/types.js'
import {
  defineLawSuite,
  failComparison,
  passComparison,
  type LawSuite,
} from './laws.js'

export interface ReleaseRouterApi {
  classifyRelease(req: ReleaseRequest): ReleaseState
  transitionRelease(
    state: ReleaseState,
    event: ReleaseEvent,
  ): ReleaseTransitionResult
  canCompleteRelease(state: ReleaseState): boolean
  projectReleaseLabels(state: ReleaseState): Record<string, string>
}

export interface ReleaseHistory {
  request: ReleaseRequest
  events: ReleaseEvent[]
}

export interface ReleaseStepObs {
  event: ReleaseEvent
  result: ReleaseTransitionResult
  canComplete: boolean
  labels: Record<string, string>
}

export interface ReleaseRunOutput {
  initialState: ReleaseState
  initialCanComplete: boolean
  initialLabels: Record<string, string>
  steps: ReleaseStepObs[]
  syntheticProbes: {
    endNoGate: boolean
    endWithGate: boolean
    nonEndNoGate: boolean
  }
}

function modelInitial(req: ReleaseRequest): ReleaseState {
  if (req.kind === 'hotfix') {
    return {
      track: 'hotfix',
      stage: 'candidate',
      kind: req.kind,
      activeGate: 'hotfix_approval',
      requiresFreezeSignoff: req.duringFreeze,
      canaryHealthy: false,
      outcome: 'in_progress',
      proofStatus: 'not_run',
      survivingMutants: 0,
    }
  }
  return {
    track: 'standard',
    stage: 'candidate',
    kind: req.kind,
    activeGate: null,
    requiresFreezeSignoff: req.kind === 'major' || req.duringFreeze,
    canaryHealthy: false,
    outcome: 'in_progress',
    proofStatus: 'not_run',
    survivingMutants: 0,
  }
}

function modelLabels(state: ReleaseState): Record<string, string> {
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

function modelStep(
  state: ReleaseState,
  event: ReleaseEvent,
): ReleaseTransitionResult {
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
    if (
      state.activeGate === 'hotfix_approval' &&
      event.type === 'approve_hotfix'
    ) {
      return { accepted: true, state: { ...state, activeGate: null } }
    }
    if (state.activeGate === 'prod_signoff' && event.type === 'approve_prod') {
      return {
        accepted: true,
        state: {
          ...state,
          activeGate: null,
          stage: 'prod',
          outcome: 'shipped',
        },
      }
    }
    if (
      state.activeGate === 'prod_signoff' &&
      event.type === 'trigger_rollback'
    ) {
      return {
        accepted: true,
        state: {
          ...state,
          activeGate: 'rollback_review',
          canaryHealthy: false,
          proofStatus: 'not_run',
          survivingMutants: 0,
        },
      }
    }
    if (
      state.activeGate === 'rollback_review' &&
      event.type === 'confirm_rollback'
    ) {
      return {
        accepted: true,
        state: {
          ...state,
          activeGate: null,
          stage: 'end',
          outcome: 'rolled_back',
        },
      }
    }
    return { accepted: false, reason: 'gate_open', state }
  }

  if (state.stage === 'candidate') {
    if (state.track === 'standard' && event.type === 'deploy_staging') {
      return { accepted: true, state: { ...state, stage: 'staging' } }
    }
    if (state.track === 'hotfix' && event.type === 'start_canary') {
      if (state.proofStatus !== 'passed' || state.survivingMutants !== 0) {
        return { accepted: false, reason: 'proof_required', state }
      }
      return {
        accepted: true,
        state: { ...state, stage: 'canary', canaryHealthy: false },
      }
    }
    return { accepted: false, reason: 'invalid_transition', state }
  }
  if (state.stage === 'staging') {
    if (event.type === 'start_canary') {
      if (state.proofStatus !== 'passed' || state.survivingMutants !== 0) {
        return { accepted: false, reason: 'proof_required', state }
      }
      return {
        accepted: true,
        state: { ...state, stage: 'canary', canaryHealthy: false },
      }
    }
    if (event.type === 'trigger_rollback') {
      return {
        accepted: true,
        state: {
          ...state,
          activeGate: 'rollback_review',
          proofStatus: 'not_run',
          survivingMutants: 0,
        },
      }
    }
    return { accepted: false, reason: 'invalid_transition', state }
  }
  if (state.stage === 'canary') {
    if (event.type === 'record_canary_health') {
      if (event.canaryHealthy === undefined) {
        return { accepted: false, reason: 'invalid_event', state }
      }
      if (!event.canaryHealthy) {
        return {
          accepted: true,
          state: {
            ...state,
            activeGate: 'rollback_review',
            canaryHealthy: false,
            proofStatus: 'not_run',
            survivingMutants: 0,
          },
        }
      }
      return { accepted: true, state: { ...state, canaryHealthy: true } }
    }
    if (event.type === 'promote_to_prod') {
      if (state.proofStatus !== 'passed' || state.survivingMutants !== 0) {
        return { accepted: false, reason: 'proof_required', state }
      }
      if (!state.canaryHealthy) {
        return { accepted: false, reason: 'canary_unhealthy', state }
      }
      if (state.requiresFreezeSignoff) {
        return {
          accepted: true,
          state: { ...state, activeGate: 'prod_signoff' },
        }
      }
      return {
        accepted: true,
        state: { ...state, stage: 'prod', outcome: 'shipped' },
      }
    }
    return { accepted: false, reason: 'invalid_transition', state }
  }
  if (state.stage === 'prod') {
    if (event.type === 'finalize_release') {
      return {
        accepted: true,
        state: { ...state, stage: 'end', outcome: 'shipped' },
      }
    }
    if (event.type === 'trigger_rollback') {
      return {
        accepted: true,
        state: {
          ...state,
          activeGate: 'rollback_review',
          canaryHealthy: false,
          proofStatus: 'not_run',
          survivingMutants: 0,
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

function classifyFailureLaw(
  event: ReleaseEvent,
  expected: ReleaseTransitionResult,
  observed: ReleaseTransitionResult,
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
  if (!expected.accepted && expected.reason === 'canary_unhealthy') {
    return 'canary-health-gate'
  }
  if (
    (!expected.accepted && expected.reason === 'proof_required') ||
    ((event.type === 'start_canary' || event.type === 'promote_to_prod') &&
      observed.accepted !== expected.accepted)
  ) {
    return 'canary-and-prod-proof-gate'
  }
  if (
    event.type === 'trigger_rollback' ||
    (event.type === 'record_canary_health' && event.canaryHealthy === false)
  ) {
    return 'rollback-resets-proof'
  }
  return 'stage-transitions'
}

export function createReleaseLawSuite(
  impl: ReleaseRouterApi = defaultRouter,
): LawSuite<ReleaseHistory, ReleaseRunOutput> {
  const kinds: ReleaseKind[] = ['minor', 'major', 'hotfix']
  const eventTypes: ReleaseEventType[] = [
    'approve_hotfix',
    'deploy_staging',
    'record_proof',
    'start_canary',
    'record_canary_health',
    'promote_to_prod',
    'approve_prod',
    'finalize_release',
    'trigger_rollback',
    'confirm_rollback',
  ]
  const proofStatuses: ProofStatus[] = ['not_run', 'passed', 'failed']

  return defineLawSuite<ReleaseHistory, ReleaseRunOutput>({
    id: 'release-train-laws',
    owns: ['src/blueprint/router.ts'],
    laws: [
      {
        id: 'initial-classification',
        statement:
          'classifyRelease routes hotfix to hotfix/candidate with hotfix_approval gate, and major or duringFreeze releases requireFreezeSignoff.',
      },
      {
        id: 'terminal-immutability',
        statement:
          'Once stage === "end", every event including record_proof rejects with already_ended.',
      },
      {
        id: 'proof-recording',
        statement:
          'record_proof updates proofStatus and survivingMutants only for defined proofStatus and non-negative integer mutants.',
      },
      {
        id: 'gate-lock',
        statement:
          'While activeGate is non-null, unrelated events reject with gate_open until the matching gate action runs.',
      },
      {
        id: 'canary-and-prod-proof-gate',
        statement:
          'start_canary and promote_to_prod require proofStatus === "passed" and survivingMutants === 0.',
      },
      {
        id: 'canary-health-gate',
        statement:
          'promote_to_prod rejects with canary_unhealthy unless canaryHealthy === true.',
      },
      {
        id: 'rollback-resets-proof',
        statement:
          'Unhealthy canary or trigger_rollback opens rollback_review and resets proofStatus to not_run and survivingMutants to 0.',
      },
      {
        id: 'stage-transitions',
        statement:
          'Standard releases traverse candidate -> staging -> canary -> prod -> end; hotfixes skip staging.',
      },
      {
        id: 'completion-predicate',
        statement:
          'canCompleteRelease returns true iff stage === "end" and activeGate === null.',
      },
      {
        id: 'label-projection',
        statement:
          'projectReleaseLabels projects all release and proof labels and release.gate iff activeGate !== null.',
      },
    ],
    fixed: [
      {
        name: 'minor-outside-freeze-ships-without-prod-signoff',
        history: {
          request: {
            id: 'f-minor',
            version: '1.2.0',
            kind: 'minor',
            duringFreeze: false,
          },
          events: [
            { type: 'deploy_staging' },
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            { type: 'start_canary' },
            { type: 'record_canary_health', canaryHealthy: true },
            { type: 'promote_to_prod' },
            { type: 'finalize_release' },
          ],
        },
      },
      {
        name: 'minor-during-freeze-requires-prod-signoff',
        history: {
          request: {
            id: 'f-minor-freeze',
            version: '1.2.1',
            kind: 'minor',
            duringFreeze: true,
          },
          events: [
            { type: 'deploy_staging' },
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            { type: 'start_canary' },
            { type: 'record_canary_health', canaryHealthy: true },
            { type: 'promote_to_prod' },
            { type: 'finalize_release' }, // blocked by prod_signoff
            { type: 'approve_prod' },
            { type: 'finalize_release' },
          ],
        },
      },
    ],
    constructed: [
      {
        name: 'major-freeze-rollback-from-prod-signoff-and-terminal',
        enters: [
          'stage:staging',
          'stage:canary',
          'gate:prod_signoff',
          'gate:rollback_review',
          'stage:end',
          'rejected:already_ended',
        ],
        history: {
          request: {
            id: 'c-major',
            version: '2.0.0',
            kind: 'major',
            duringFreeze: false,
          },
          events: [
            { type: 'start_canary' }, // invalid_transition in candidate for standard
            { type: 'deploy_staging' },
            { type: 'finalize_release' }, // invalid_transition in staging
            { type: 'start_canary' }, // proof_required (not_run)
            { type: 'record_proof', proofStatus: 'passed' }, // invalid_event
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 1.5 }, // invalid_event
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: -1 }, // invalid_event
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 1 }, // >0
            { type: 'start_canary' }, // proof_required (1 mutant)
            { type: 'record_proof', proofStatus: 'failed', survivingMutants: 0 },
            { type: 'start_canary' }, // proof_required (failed)
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            { type: 'start_canary' },
            { type: 'record_canary_health' }, // invalid_event
            { type: 'finalize_release' }, // invalid_transition in canary
            { type: 'promote_to_prod' }, // canary_unhealthy
            { type: 'record_canary_health', canaryHealthy: true },
            { type: 'record_proof', proofStatus: 'failed', survivingMutants: 0 },
            { type: 'promote_to_prod' }, // proof_required (failed)
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 1 },
            { type: 'promote_to_prod' }, // proof_required (1 mutant)
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            { type: 'promote_to_prod' }, // opens prod_signoff
            { type: 'trigger_rollback' }, // prod_signoff -> rollback_review
            { type: 'approve_prod' }, // gate_open
            { type: 'confirm_rollback' },
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 }, // already_ended
          ],
        },
      },
      {
        name: 'hotfix-skips-staging-and-canary-unhealthy-triggers-rollback',
        enters: [
          'gate:hotfix_approval',
          'stage:canary',
          'gate:rollback_review',
          'stage:end',
        ],
        history: {
          request: {
            id: 'c-hotfix',
            version: '1.2.2',
            kind: 'hotfix',
            duringFreeze: true,
          },
          events: [
            { type: 'start_canary' }, // gate_open (hotfix_approval)
            { type: 'approve_hotfix' },
            { type: 'deploy_staging' }, // invalid_transition for hotfix
            { type: 'start_canary' }, // proof_required (not_run)
            { type: 'record_proof', proofStatus: 'failed', survivingMutants: 0 },
            { type: 'start_canary' }, // proof_required (failed)
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 1 },
            { type: 'start_canary' }, // proof_required (1 mutant)
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            { type: 'start_canary' },
            { type: 'record_canary_health', canaryHealthy: false },
            { type: 'confirm_rollback' },
          ],
        },
      },
      {
        name: 'staging-and-prod-trigger-rollback',
        enters: ['stage:staging', 'stage:prod', 'gate:rollback_review', 'stage:end'],
        history: {
          request: {
            id: 'c-rb',
            version: '1.3.0',
            kind: 'minor',
            duringFreeze: false,
          },
          events: [
            { type: 'deploy_staging' },
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            { type: 'start_canary' },
            { type: 'record_canary_health', canaryHealthy: true },
            { type: 'promote_to_prod' },
            { type: 'approve_hotfix' }, // invalid_transition in prod
            { type: 'trigger_rollback' },
            { type: 'confirm_rollback' },
          ],
        },
      },
      {
        name: 'staging-direct-rollback',
        enters: ['stage:staging', 'gate:rollback_review', 'stage:end'],
        history: {
          request: {
            id: 'c-stage-rb',
            version: '1.4.0',
            kind: 'minor',
            duringFreeze: false,
          },
          events: [
            { type: 'deploy_staging' },
            { type: 'trigger_rollback' },
            { type: 'confirm_rollback' },
          ],
        },
      },
    ],
    calibrations: [
      {
        name: 'wrong-hotfix-track',
        law: 'initial-classification',
        history: {
          request: {
            id: 'cal-1',
            version: '1.0.1',
            kind: 'hotfix',
            duringFreeze: false,
          },
          events: [],
        },
        corrupt(obs) {
          obs.initialState.track = 'standard'
          return obs
        },
      },
      {
        name: 'bypass-canary-proof-gate',
        law: 'canary-and-prod-proof-gate',
        history: {
          request: {
            id: 'cal-2',
            version: '1.0.2',
            kind: 'minor',
            duringFreeze: false,
          },
          events: [{ type: 'deploy_staging' }, { type: 'start_canary' }],
        },
        corrupt(obs) {
          const step = obs.steps[1]
          if (step) {
            step.result = {
              accepted: true,
              state: { ...step.result.state, stage: 'canary' },
            }
          }
          return obs
        },
      },
      {
        name: 'bypass-canary-health-gate',
        law: 'canary-health-gate',
        history: {
          request: {
            id: 'cal-3',
            version: '1.0.3',
            kind: 'minor',
            duringFreeze: false,
          },
          events: [
            { type: 'deploy_staging' },
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            { type: 'start_canary' },
            { type: 'promote_to_prod' },
          ],
        },
        corrupt(obs) {
          const step = obs.steps[3]
          if (step) {
            step.result = {
              accepted: true,
              state: { ...step.result.state, stage: 'prod' },
            }
          }
          return obs
        },
      },
      {
        name: 'bypass-hotfix-gate-lock',
        law: 'gate-lock',
        history: {
          request: {
            id: 'cal-4',
            version: '1.0.4',
            kind: 'hotfix',
            duringFreeze: false,
          },
          events: [{ type: 'start_canary' }],
        },
        corrupt(obs) {
          const step = obs.steps[0]
          if (step) {
            step.result = {
              accepted: true,
              state: { ...step.result.state, stage: 'canary' },
            }
          }
          return obs
        },
      },
      {
        name: 'miss-rollback-proof-reset',
        law: 'rollback-resets-proof',
        history: {
          request: {
            id: 'cal-5',
            version: '1.0.5',
            kind: 'minor',
            duringFreeze: false,
          },
          events: [
            { type: 'deploy_staging' },
            { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
            { type: 'trigger_rollback' },
          ],
        },
        corrupt(obs) {
          const step = obs.steps[2]
          if (step) {
            step.result = {
              accepted: true,
              state: { ...step.result.state, proofStatus: 'passed' },
            }
          }
          return obs
        },
      },
    ],
    generate(rng) {
      const request: ReleaseRequest = {
        id: `rel-${rng.int(1, 99999)}`,
        version: `1.${rng.int(0, 9)}.${rng.int(0, 20)}`,
        kind: rng.pick(kinds),
        duringFreeze: rng.bool(0.4),
      }
      const events = rng.array<ReleaseEvent>(() => {
        const type = rng.pick(eventTypes)
        if (type === 'record_proof') {
          const mutants = rng.pick([undefined, -1, 0, 1, 2, 1.5])
          return {
            type,
            ...(rng.bool(0.85) ? { proofStatus: rng.pick(proofStatuses) } : {}),
            ...(mutants !== undefined ? { survivingMutants: mutants } : {}),
          }
        }
        if (type === 'record_canary_health') {
          return {
            type,
            ...(rng.bool(0.85) ? { canaryHealthy: rng.bool(0.6) } : {}),
          }
        }
        return { type }
      }, 1, 14)
      return { request, events }
    },
    run(history) {
      const states: string[] = []
      const initialState = impl.classifyRelease(history.request)
      states.push(`stage:${initialState.stage}`)
      if (initialState.activeGate) {
        states.push(`gate:${initialState.activeGate}`)
      }

      let current = initialState
      const steps: ReleaseStepObs[] = []
      for (const event of history.events) {
        const result = impl.transitionRelease(current, event)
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
          canComplete: impl.canCompleteRelease(current),
          labels: impl.projectReleaseLabels(current),
        })
      }

      const probeBase: ReleaseState = {
        track: 'standard',
        stage: 'end',
        kind: 'minor',
        activeGate: null,
        requiresFreezeSignoff: false,
        canaryHealthy: true,
        outcome: 'shipped',
        proofStatus: 'passed',
        survivingMutants: 0,
      }

      return {
        states,
        output: {
          initialState,
          initialCanComplete: impl.canCompleteRelease(initialState),
          initialLabels: impl.projectReleaseLabels(initialState),
          steps,
          syntheticProbes: {
            endNoGate: impl.canCompleteRelease(probeBase),
            endWithGate: impl.canCompleteRelease({
              ...probeBase,
              activeGate: 'rollback_review',
            }),
            nonEndNoGate: impl.canCompleteRelease({
              ...probeBase,
              stage: 'prod',
            }),
          },
        },
      }
    },
    model(history) {
      const initialState = modelInitial(history.request)
      let current = initialState
      const steps: ReleaseStepObs[] = []
      for (const event of history.events) {
        const result = modelStep(current, event)
        current = result.state
        steps.push({
          event,
          result,
          canComplete: current.stage === 'end' && current.activeGate === null,
          labels: modelLabels(current),
        })
      }
      return {
        initialState,
        initialCanComplete:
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
          'classifyRelease returned unexpected initial state',
          { observed: observed.initialState, expected: expected.initialState },
        )
      }
      if (observed.initialCanComplete !== expected.initialCanComplete) {
        return failComparison(
          'completion-predicate',
          'canCompleteRelease mismatch on initial state',
        )
      }
      if (!stableEquals(observed.initialLabels, expected.initialLabels)) {
        return failComparison(
          'label-projection',
          'projectReleaseLabels mismatch on initial state',
        )
      }
      if (!stableEquals(observed.syntheticProbes, expected.syntheticProbes)) {
        return failComparison(
          'completion-predicate',
          'canCompleteRelease failed boundary probes',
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
        if (obs.canComplete !== exp.canComplete) {
          return failComparison(
            'completion-predicate',
            `canCompleteRelease mismatch at step ${i}`,
          )
        }
        if (!stableEquals(obs.labels, exp.labels)) {
          return failComparison(
            'label-projection',
            `projectReleaseLabels mismatch at step ${i}`,
          )
        }
      }
      return passComparison()
    },
  })
}
