import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  loadAndValidateBlueprint,
  validateBlueprintConfig,
} from '../src/blueprint/validator.js'

const FORBIDDEN_VENDORS = ['wa' + 'rp', 'ver' + 'cel', 'tan' + 'stack']

function collectProjectFiles(dir: string, root: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir)) {
    if (
      entry === 'node_modules' ||
      entry === 'dist' ||
      entry === '.git' ||
      entry === '.workbench' ||
      entry === 'package-lock.json'
    ) {
      continue
    }
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      results.push(...collectProjectFiles(full, root))
    } else if (st.isFile()) {
      results.push(full)
    }
  }
  return results
}

describe('blueprint validation and self-ownership checks', () => {
  it('validates the repository blueprint directory cleanly', () => {
    const blueprintDir = resolve(process.cwd(), 'blueprint')
    const { config, validation } = loadAndValidateBlueprint(blueprintDir)
    expect(validation.valid).toBe(true)
    expect(validation.errors).toEqual([])
    expect(config?.name).toBe('default-blueprint')
    expect(validation.summary.channels).toBe(4)
    expect(validation.summary.roles).toBe(3)
    expect(validation.summary.tracks).toBe(2)
  })

  it('rejects missing channels, unknown role references, and broken stage transitions', () => {
    const result = validateBlueprintConfig({
      version: '1.0',
      name: 'broken',
      channels: ['inbox'],
      roles: { builder: 'roles/builder.md' },
      gates: ['scoping'],
      tracks: {
        work: {
          initialStage: 'missing',
          ownerRole: 'unknown',
          stages: {
            triage: { description: '', transitions: ['nowhere'] },
          },
        },
      },
      verificationPolicy: {
        requireProofBeforeReview: false,
        maxSurvivingMutants: -1,
      },
    })

    expect(result.valid).toBe(false)
    expect(result.errors.length).toBeGreaterThanOrEqual(6)
  })

  it('contains zero references to external template vendors across the repository', () => {
    const root = process.cwd()
    const files = collectProjectFiles(root, root)
    const hits: string[] = []

    for (const file of files) {
      const content = readFileSync(file, 'utf8').toLowerCase()
      for (const token of FORBIDDEN_VENDORS) {
        if (content.includes(token)) {
          hits.push(`${file} matched "${token}"`)
        }
      }
    }

    expect(hits).toEqual([])
  })
})
