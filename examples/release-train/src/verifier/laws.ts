import { createRng, type SeededRng } from './prng.js'

export interface LawDefinition {
  id: string
  statement: string
}

export interface ComparisonResult {
  passed: boolean
  law?: string
  message?: string
  diff?: unknown
}

export interface ConstructedHistory<H> {
  name: string
  history: H
  enters: string[]
}

export interface FixedHistory<H> {
  name: string
  history: H
}

export interface CalibrationCase<H, O> {
  name: string
  law: string
  history: H
  enters?: string[]
  corrupt: (observed: O) => O
}

export interface ObservedRun<O> {
  output: O
  states: string[]
}

export interface LawSuite<H, O> {
  id: string
  owns: string[]
  laws: LawDefinition[]
  fixed: FixedHistory<H>[]
  constructed: ConstructedHistory<H>[]
  calibrations: CalibrationCase<H, O>[]
  generate: (rng: SeededRng) => H
  run: (history: H) => ObservedRun<O>
  model: (history: H) => O
  compare: (observed: O, expected: O) => ComparisonResult
}

export interface LawFailure {
  kind: 'fixed' | 'constructed' | 'fuzzed' | 'calibration'
  name: string
  law: string
  message: string
  seed?: number
  runIndex?: number
  diff?: unknown
}

export interface LawSuiteReport {
  suiteId: string
  passed: boolean
  seed: number
  counts: {
    fixed: number
    constructed: number
    fuzzed: number
    calibrations: number
    totalChecks: number
  }
  failures: LawFailure[]
}

export function defineLawSuite<H, O>(suite: LawSuite<H, O>): LawSuite<H, O> {
  return suite
}

export function passComparison(): ComparisonResult {
  return { passed: true }
}

export function failComparison(
  law: string,
  message: string,
  diff?: unknown,
): ComparisonResult {
  return { passed: false, law, message, diff }
}

export function runLawSuite<H, O>(
  suite: LawSuite<H, O>,
  options?: { runs?: number; seed?: number },
): LawSuiteReport {
  const runs = options?.runs ?? 200
  const seed = options?.seed ?? 20261212
  const failures: LawFailure[] = []

  for (const item of suite.fixed) {
    const observed = suite.run(item.history)
    const expected = suite.model(item.history)
    const cmp = suite.compare(observed.output, expected)
    if (!cmp.passed) {
      failures.push({
        kind: 'fixed',
        name: item.name,
        law: cmp.law ?? 'unspecified',
        message: cmp.message ?? 'Fixed history failed model comparison',
        diff: cmp.diff,
      })
    }
  }

  for (const item of suite.constructed) {
    const observed = suite.run(item.history)
    const expected = suite.model(item.history)
    const cmp = suite.compare(observed.output, expected)
    if (!cmp.passed) {
      failures.push({
        kind: 'constructed',
        name: item.name,
        law: cmp.law ?? 'unspecified',
        message: cmp.message ?? 'Constructed history failed model comparison',
        diff: cmp.diff,
      })
      continue
    }
    const missingStates = item.enters.filter(
      (stateName) => !observed.states.includes(stateName),
    )
    if (missingStates.length > 0) {
      failures.push({
        kind: 'constructed',
        name: item.name,
        law: 'reachability',
        message: `Constructed history did not enter required states: ${missingStates.join(', ')}`,
      })
    }
  }

  const rng = createRng(seed)
  for (let i = 0; i < runs; i += 1) {
    const history = suite.generate(rng)
    const observed = suite.run(history)
    const expected = suite.model(history)
    const cmp = suite.compare(observed.output, expected)
    if (!cmp.passed) {
      failures.push({
        kind: 'fuzzed',
        name: `seed=${seed}#${i}`,
        law: cmp.law ?? 'unspecified',
        message: cmp.message ?? 'Fuzzed history failed model comparison',
        seed,
        runIndex: i,
        diff: cmp.diff,
      })
      break
    }
  }

  for (const cal of suite.calibrations) {
    const observed = suite.run(cal.history)
    const expected = suite.model(cal.history)
    const cleanCmp = suite.compare(observed.output, expected)
    if (!cleanCmp.passed) {
      failures.push({
        kind: 'calibration',
        name: cal.name,
        law: cleanCmp.law ?? cal.law,
        message: `Uncorrupted calibration baseline failed: ${cleanCmp.message ?? ''}`,
        diff: cleanCmp.diff,
      })
      continue
    }

    if (cal.enters && cal.enters.length > 0) {
      const missing = cal.enters.filter((s) => !observed.states.includes(s))
      if (missing.length > 0) {
        failures.push({
          kind: 'calibration',
          name: cal.name,
          law: cal.law,
          message: `Calibration baseline missed states: ${missing.join(', ')}`,
        })
        continue
      }
    }

    const corrupted = cal.corrupt(structuredClone(observed.output))
    const corruptedCmp = suite.compare(corrupted, expected)
    if (corruptedCmp.passed) {
      failures.push({
        kind: 'calibration',
        name: cal.name,
        law: cal.law,
        message: 'Calibration corruption was NOT detected by compare()',
      })
    } else if (corruptedCmp.law !== cal.law) {
      failures.push({
        kind: 'calibration',
        name: cal.name,
        law: cal.law,
        message: `Calibration failed under "${corruptedCmp.law ?? 'none'}" instead of expected "${cal.law}"`,
      })
    }
  }

  return {
    suiteId: suite.id,
    passed: failures.length === 0,
    seed,
    counts: {
      fixed: suite.fixed.length,
      constructed: suite.constructed.length,
      fuzzed: runs,
      calibrations: suite.calibrations.length,
      totalChecks:
        suite.fixed.length +
        suite.constructed.length +
        runs +
        suite.calibrations.length,
    },
    failures,
  }
}

export function assertLawSuite(report: LawSuiteReport): void {
  if (report.passed) {
    return
  }
  const details = report.failures
    .map(
      (f) =>
        `[${f.kind}] ${f.name} (${f.law}): ${f.message}${
          f.diff !== undefined ? ` diff=${JSON.stringify(f.diff)}` : ''
        }`,
    )
    .join('\n')
  throw new Error(`Law suite "${report.suiteId}" failed:\n${details}`)
}
