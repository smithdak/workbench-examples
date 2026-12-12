export type Severity = 'sev1' | 'sev2' | 'sev3' | 'sev4'

export type IncidentTrack = 'noise' | 'active'

export type IncidentStage =
  | 'triage'
  | 'investigate'
  | 'mitigate'
  | 'postmortem'
  | 'end'

export type IncidentGate =
  | 'commander_ack'
  | 'all_clear'
  | 'postmortem_signoff'

export type ProofStatus = 'not_run' | 'passed' | 'failed'

export interface IncidentAlert {
  id: string
  severity: Severity
  title: string
  customerImpact: boolean
}

export interface IncidentState {
  track: IncidentTrack
  stage: IncidentStage
  severity: Severity
  activeGate: IncidentGate | null
  commanderAcked: boolean
  requiresPostmortem: boolean
  proofStatus: ProofStatus
  survivingMutants: number
}

export type IncidentEventType =
  | 'ack_commander'
  | 'dismiss_noise'
  | 'escalate_incident'
  | 'begin_mitigation'
  | 'record_proof'
  | 'propose_all_clear'
  | 'confirm_all_clear'
  | 'reopen_mitigation'
  | 'submit_postmortem'
  | 'approve_postmortem'

export interface IncidentEvent {
  type: IncidentEventType
  requiresCommander?: boolean
  requiresPostmortem?: boolean
  proofStatus?: ProofStatus
  survivingMutants?: number
}

export type IncidentRejectionReason =
  | 'already_ended'
  | 'gate_open'
  | 'proof_required'
  | 'invalid_event'
  | 'invalid_transition'

export type IncidentTransitionResult =
  | { accepted: true; state: IncidentState }
  | { accepted: false; reason: IncidentRejectionReason; state: IncidentState }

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
    requireProofBeforeAllClear: boolean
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
