import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runMutationGapCheck } from '../src/verifier/gaps.js'
import { generateMutants } from '../src/verifier/mutator.js'
import {
  createIncidentLawSuite,
  type IncidentRouterApi,
} from '../src/verifier/router-laws.js'

describe('incident-response AST mutation gap check', () => {
  it('kills 100% of AST mutants in src/blueprint/router.ts', async () => {
    const routerPath = resolve(process.cwd(), 'src/blueprint/router.ts')
    const mutants = generateMutants(routerPath, readFileSync(routerPath, 'utf8'))
    expect(mutants.length).toBeGreaterThan(20)

    const gapReport = await runMutationGapCheck<IncidentRouterApi, unknown, unknown>({
      filePath: routerPath,
      createSuite: (mod) =>
        createIncidentLawSuite(mod) as ReturnType<
          Parameters<
            typeof runMutationGapCheck<IncidentRouterApi, unknown, unknown>
          >[0]['createSuite']
        >,
      runs: 60,
      seed: 20261212,
    })

    expect(gapReport.survived).toBe(0)
    expect(gapReport.killed).toBe(mutants.length)
  })
})
