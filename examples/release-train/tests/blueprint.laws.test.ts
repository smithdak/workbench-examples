import { describe, expect, it } from 'vitest'
import { assertLawSuite, runLawSuite } from '../src/verifier/laws.js'
import { createReleaseLawSuite } from '../src/verifier/router-laws.js'

describe('release-train router behavioral laws', () => {
  it('satisfies every law across fixed, constructed, fuzzed, and calibration runs', () => {
    const report = runLawSuite(createReleaseLawSuite(), {
      runs: 250,
      seed: 20261212,
    })
    assertLawSuite(report)
    expect(report.passed).toBe(true)
    expect(report.counts.calibrations).toBeGreaterThanOrEqual(5)
  })
})
