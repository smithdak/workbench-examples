import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { BlueprintConfig, BlueprintValidationResult } from './types.js'

const REQUIRED_CHANNELS = ['alerts', 'incidents', 'postmortems', 'proofs'] as const
const REQUIRED_GATES = ['commander_ack', 'all_clear', 'postmortem_signoff'] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateBlueprintConfig(
  raw: unknown,
  blueprintDir?: string,
): BlueprintValidationResult {
  const errors: string[] = []

  if (!isRecord(raw)) {
    return {
      valid: false,
      errors: ['blueprint.json must be a JSON object'],
      summary: {
        name: '',
        version: '',
        channels: 0,
        roles: 0,
        tracks: 0,
        stages: 0,
        gates: 0,
      },
    }
  }

  const version = typeof raw.version === 'string' ? raw.version.trim() : ''
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (!version) errors.push('Missing non-empty string field: version')
  if (!name) errors.push('Missing non-empty string field: name')

  const channels = Array.isArray(raw.channels)
    ? raw.channels.filter((item): item is string => typeof item === 'string')
    : []
  for (const requiredChannel of REQUIRED_CHANNELS) {
    if (!channels.includes(requiredChannel)) {
      errors.push(`Missing required channel: ${requiredChannel}`)
    }
  }

  const roles = isRecord(raw.roles) ? raw.roles : null
  if (!roles) {
    errors.push('roles must be an object')
  } else {
    for (const [roleName, rolePath] of Object.entries(roles)) {
      if (typeof rolePath !== 'string' || !rolePath.trim()) {
        errors.push(`Role "${roleName}" must map to a file path`)
        continue
      }
      if (blueprintDir !== undefined && !existsSync(resolve(blueprintDir, rolePath))) {
        errors.push(`Role "${roleName}" file does not exist: ${rolePath}`)
      }
    }
  }

  const gates = Array.isArray(raw.gates)
    ? raw.gates.filter((item): item is string => typeof item === 'string')
    : []
  for (const requiredGate of REQUIRED_GATES) {
    if (!gates.includes(requiredGate)) {
      errors.push(`Missing required gate: ${requiredGate}`)
    }
  }

  const tracks = isRecord(raw.tracks) ? raw.tracks : null
  let totalStages = 0
  if (!tracks) {
    errors.push('tracks must be an object')
  } else {
    for (const trackName of ['noise', 'active']) {
      if (!(trackName in tracks)) {
        errors.push(`Missing required track: ${trackName}`)
      }
    }

    for (const [trackName, trackVal] of Object.entries(tracks)) {
      if (!isRecord(trackVal)) {
        errors.push(`Track "${trackName}" must be an object`)
        continue
      }
      const ownerRole =
        typeof trackVal.ownerRole === 'string' ? trackVal.ownerRole : ''
      if (!ownerRole || (roles && !(ownerRole in roles))) {
        errors.push(`Track "${trackName}" references unknown ownerRole "${ownerRole}"`)
      }
      const stages = isRecord(trackVal.stages) ? trackVal.stages : null
      if (!stages) {
        errors.push(`Track "${trackName}" must define stages`)
        continue
      }
      const stageNames = Object.keys(stages)
      totalStages += stageNames.length
      if (!stageNames.includes(String(trackVal.initialStage ?? ''))) {
        errors.push(`Track "${trackName}" initialStage is invalid`)
      }
      if (!stageNames.includes('end')) {
        errors.push(`Track "${trackName}" must define an "end" stage`)
      }
      for (const [stageName, stageVal] of Object.entries(stages)) {
        if (!isRecord(stageVal) || !Array.isArray(stageVal.transitions)) {
          errors.push(`Stage "${trackName}.${stageName}" is invalid`)
          continue
        }
        for (const target of stageVal.transitions) {
          const inCurrent = stageNames.includes(String(target))
          const inActive =
            trackName === 'noise' &&
            isRecord(tracks.active) &&
            isRecord(tracks.active.stages) &&
            String(target) in tracks.active.stages
          if (!inCurrent && !inActive) {
            errors.push(`Stage "${trackName}.${stageName}" targets unknown "${String(target)}"`)
          }
        }
      }
    }
  }

  const policy = isRecord(raw.verificationPolicy)
    ? raw.verificationPolicy
    : null
  if (!policy || policy.requireProofBeforeAllClear !== true) {
    errors.push('verificationPolicy.requireProofBeforeAllClear must be true')
  }

  return {
    valid: errors.length === 0,
    errors,
    summary: {
      name,
      version,
      channels: channels.length,
      roles: roles ? Object.keys(roles).length : 0,
      tracks: tracks ? Object.keys(tracks).length : 0,
      stages: totalStages,
      gates: gates.length,
    },
  }
}

export function loadAndValidateBlueprint(blueprintDir: string): {
  config: BlueprintConfig | null
  validation: BlueprintValidationResult
} {
  const configPath = resolve(blueprintDir, 'blueprint.json')
  if (!existsSync(configPath)) {
    return {
      config: null,
      validation: {
        valid: false,
        errors: [`Missing blueprint config at ${configPath}`],
        summary: {
          name: '',
          version: '',
          channels: 0,
          roles: 0,
          tracks: 0,
          stages: 0,
          gates: 0,
        },
      },
    }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(configPath, 'utf8'))
  } catch (error: unknown) {
    return {
      config: null,
      validation: {
        valid: false,
        errors: [error instanceof Error ? error.message : String(error)],
        summary: {
          name: '',
          version: '',
          channels: 0,
          roles: 0,
          tracks: 0,
          stages: 0,
          gates: 0,
        },
      },
    }
  }
  const validation = validateBlueprintConfig(parsed, blueprintDir)
  return {
    config: validation.valid ? (parsed as BlueprintConfig) : null,
    validation,
  }
}
