import { describe, expect, it } from 'vitest'
import { assertLawSuite, runLawSuite } from '../src/verifier/laws.js'
import { createRouterLawSuite } from '../src/verifier/router-laws.js'

describe('blueprint router behavioral laws', () => {
  it('satisfies every law across fixed, constructed, fuzzed, and calibration runs', () => {
    const suite = createRouterLawSuite()
    const report = runLawSuite(suite, { runs: 250, seed: 20261212 })
    assertLawSuite(report)
    expect(report.passed).toBe(true)
    expect(report.counts.calibrations).toBeGreaterThanOrEqual(5)
    expect(report.counts.fuzzed).toBe(250)
  })
})
