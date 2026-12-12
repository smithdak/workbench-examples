import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  loadAndValidateBlueprint,
  validateBlueprintConfig,
} from '../src/blueprint/validator.js'

describe('release-train blueprint validation', () => {
  it('validates blueprint/blueprint.json cleanly', () => {
    const { config, validation } = loadAndValidateBlueprint(
      resolve(process.cwd(), 'blueprint'),
    )
    expect(validation.valid).toBe(true)
    expect(config?.name).toBe('release-train')
    expect(validation.summary.channels).toBe(4)
  })

  it('rejects missing channels, tracks, and policy', () => {
    const res = validateBlueprintConfig({
      version: '1.0',
      name: 'bad',
      channels: ['releases'],
      roles: {},
      gates: [],
      tracks: {},
      verificationPolicy: { requireProofBeforeCanary: false },
    })
    expect(res.valid).toBe(false)
    expect(res.errors.length).toBeGreaterThanOrEqual(4)
  })
})
