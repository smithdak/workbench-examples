export type RequestKind = 'question' | 'bug' | 'feature' | 'review'

export type Track = 'research' | 'work'

export type Stage =
  | 'research'
  | 'triage'
  | 'spec'
  | 'implement'
  | 'review'
  | 'end'

export type GateKind = 'scoping' | 'approval' | 'handoff'

export type ProofStatus = 'not_run' | 'passed' | 'failed'

export type ReviewVerdict =
  | 'pending'
  | 'approved'
  | 'revision_needed'
  | 'changes_waived'

export interface WorkRequest {
  id: string
  kind: RequestKind
  title: string
  needsSpec: boolean
  hasOpenScoping: boolean
  existingPrNumber?: number
}

export interface WorkState {
  track: Track
  stage: Stage
  activeGate: GateKind | null
  specApproved: boolean
  reviewVerdict: ReviewVerdict
  proofStatus: ProofStatus
  survivingMutants: number
}

export type TransitionEventType =
  | 'resolve_scoping'
  | 'escalate_to_work'
  | 'resolve_research'
  | 'triage_complete'
  | 'submit_spec'
  | 'approve_spec'
  | 'record_proof'
  | 'finish_implement'
  | 'review_verdict'
  | 'human_merge'
  | 'human_close'

export interface TransitionEvent {
  type: TransitionEventType
  needsSpec?: boolean
  skipReview?: boolean
  proofStatus?: ProofStatus
  survivingMutants?: number
  reviewVerdict?: Exclude<ReviewVerdict, 'pending'>
}

export type RejectionReason =
  | 'already_ended'
  | 'gate_open'
  | 'proof_required'
  | 'invalid_event'
  | 'invalid_transition'

export type TransitionResult =
  | { accepted: true; state: WorkState }
  | { accepted: false; reason: RejectionReason; state: WorkState }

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
    requireProofBeforeReview: boolean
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
