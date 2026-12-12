import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { RouterApi } from '../src/verifier/router-laws.js'
import { runMutationGapCheck } from '../src/verifier/gaps.js'
import {
  defineLawSuite,
  failComparison,
  passComparison,
  runLawSuite,
} from '../src/verifier/laws.js'
import { generateMutants } from '../src/verifier/mutator.js'
import { createRng } from '../src/verifier/prng.js'
import { createRouterLawSuite } from '../src/verifier/router-laws.js'

describe('self-owned verification engine', () => {
  it('generates identical PRNG sequences for identical seeds', () => {
    const a = createRng(4242)
    const b = createRng(4242)
    const seqA = Array.from({ length: 10 }, () => a.int(0, 1000))
    const seqB = Array.from({ length: 10 }, () => b.int(0, 1000))
    expect(seqA).toEqual(seqB)
  })

  it('catches missing constructed states, model mismatches, and broken calibrations', () => {
    const broken = defineLawSuite<{ x: number }, { y: number }>({
      id: 'broken-demo',
      owns: [],
      laws: [{ id: 'identity', statement: 'y equals x' }],
      fixed: [{ name: 'mismatch', history: { x: 2 } }],
      constructed: [
        { name: 'missing-state', history: { x: 1 }, enters: ['never-entered'] },
      ],
      calibrations: [
        {
          name: 'undetected-corruption',
          law: 'identity',
          history: { x: 5 },
          corrupt: (o) => o,
        },
      ],
      generate: (rng) => ({ x: rng.int(1, 10) }),
      run: (h) => ({ output: { y: h.x + 1 }, states: ['only-this'] }),
      model: (h) => ({ y: h.x }),
      compare: (obs, exp) =>
        obs.y === exp.y
          ? passComparison()
          : failComparison('identity', 'y !== x'),
    })

    const report = runLawSuite(broken, { runs: 5, seed: 1 })
    expect(report.passed).toBe(false)
    expect(report.failures.some((f) => f.kind === 'fixed')).toBe(true)
    expect(report.failures.some((f) => f.kind === 'constructed')).toBe(true)
    expect(report.failures.some((f) => f.kind === 'fuzzed')).toBe(true)
    expect(report.failures.some((f) => f.kind === 'calibration')).toBe(true)
  })

  it('generates real AST mutants and kills 100% of router.ts mutants', async () => {
    const routerPath = resolve(process.cwd(), 'src/blueprint/router.ts')
    const source = readFileSync(routerPath, 'utf8')
    const mutants = generateMutants(routerPath, source)
    expect(mutants.length).toBeGreaterThan(20)

    const gapReport = await runMutationGapCheck<RouterApi, unknown, unknown>({
      filePath: routerPath,
      createSuite: (mod) =>
        createRouterLawSuite(mod) as ReturnType<
          Parameters<typeof runMutationGapCheck<RouterApi, unknown, unknown>>[0]['createSuite']
        >,
      runs: 60,
      seed: 20261212,
    })

    expect(gapReport.totalMutants).toBe(mutants.length)
    expect(gapReport.survived).toBe(0)
    expect(gapReport.killed).toBe(gapReport.totalMutants)
  })

  it('reports surviving mutants when given an intentionally weak suite', async () => {
    const routerPath = resolve(process.cwd(), 'src/blueprint/router.ts')
    const weakGapReport = await runMutationGapCheck<RouterApi, { n: number }, boolean>({
      filePath: routerPath,
      createSuite: (mod) =>
        defineLawSuite({
          id: 'weak-suite',
          owns: [routerPath],
          laws: [{ id: 'trivial', statement: 'classify returns an object' }],
          fixed: [{ name: 'basic', history: { n: 1 } }],
          constructed: [],
          calibrations: [],
          generate: (rng) => ({ n: rng.int(1, 5) }),
          run: () => {
            const st = mod.classifyRequest({
              id: 'w',
              kind: 'feature',
              title: 'x',
              needsSpec: false,
              hasOpenScoping: false,
            })
            return { output: typeof st.stage === 'string', states: [] }
          },
          model: () => true,
          compare: (o, e) =>
            o === e
              ? passComparison()
              : failComparison('trivial', 'unexpected'),
        }),
      runs: 2,
      seed: 1,
    })

    expect(weakGapReport.survived).toBeGreaterThan(0)
  })
})
