export type ReleaseKind = 'minor' | 'major' | 'hotfix'

export type ReleaseTrack = 'standard' | 'hotfix'

export type ReleaseStage = 'candidate' | 'staging' | 'canary' | 'prod' | 'end'

export type ReleaseGate =
  | 'hotfix_approval'
  | 'prod_signoff'
  | 'rollback_review'

export type ReleaseOutcome = 'in_progress' | 'shipped' | 'rolled_back'

export type ProofStatus = 'not_run' | 'passed' | 'failed'

export interface ReleaseRequest {
  id: string
  version: string
  kind: ReleaseKind
  duringFreeze: boolean
}

export interface ReleaseState {
  track: ReleaseTrack
  stage: ReleaseStage
  kind: ReleaseKind
  activeGate: ReleaseGate | null
  requiresFreezeSignoff: boolean
  canaryHealthy: boolean
  outcome: ReleaseOutcome
  proofStatus: ProofStatus
  survivingMutants: number
}

export type ReleaseEventType =
  | 'approve_hotfix'
  | 'deploy_staging'
  | 'record_proof'
  | 'start_canary'
  | 'record_canary_health'
  | 'promote_to_prod'
  | 'approve_prod'
  | 'finalize_release'
  | 'trigger_rollback'
  | 'confirm_rollback'

export interface ReleaseEvent {
  type: ReleaseEventType
  canaryHealthy?: boolean
  proofStatus?: ProofStatus
  survivingMutants?: number
}

export type ReleaseRejectionReason =
  | 'already_ended'
  | 'gate_open'
  | 'proof_required'
  | 'canary_unhealthy'
  | 'invalid_event'
  | 'invalid_transition'

export type ReleaseTransitionResult =
  | { accepted: true; state: ReleaseState }
  | { accepted: false; reason: ReleaseRejectionReason; state: ReleaseState }

export interface BlueprintStageConfig {
  description: string
  transitions: string[]
}

export interface BlueprintTrackConfig {
  initialStage: string
  ownerRole: string
  stages: Record<string, BlueprintStageConfig>
}

export interface BlueprintConfig {
  version: string
  name: string
  channels: string[]
  roles: Record<string, string>
  tracks: Record<string, BlueprintTrackConfig>
  gates: string[]
  verificationPolicy: {
    requireProofBeforeCanary: boolean
    maxSurvivingMutants: number
  }
}

export interface BlueprintValidationResult {
  valid: boolean
  errors: string[]
  summary: {
    name: string
    version: string
    channels: number
    roles: number
    tracks: number
    stages: number
    gates: number
  }
}
