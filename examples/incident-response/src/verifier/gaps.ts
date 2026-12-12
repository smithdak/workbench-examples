import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import { runLawSuite, type LawSuite } from './laws.js'
import { applyMutant, generateMutants, type Mutant } from './mutator.js'

export interface GapReport {
  filePath: string
  totalMutants: number
  killed: number
  survived: number
  gaps: Mutant[]
  durationMs: number
}

function transpileToJs(source: string): string {
  const result = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.ESNext,
      isolatedModules: true,
    },
  })
  return result.outputText
}

export async function runMutationGapCheck<TMod, H, O>(options: {
  filePath: string
  createSuite: (mod: TMod) => LawSuite<H, O>
  runs?: number
  seed?: number
}): Promise<GapReport> {
  const startedAt = Date.now()
  const source = readFileSync(options.filePath, 'utf8')
  const mutants = generateMutants(options.filePath, source)
  const tempDir = mkdtempSync(join(tmpdir(), 'workbench-gaps-'))
  const runs = options.runs ?? 60
  const seed = options.seed ?? 20261212

  try {
    // Baseline verification before introducing mutants
    const baselinePath = join(tempDir, 'baseline.mjs')
    writeFileSync(baselinePath, transpileToJs(source), 'utf8')
    const baselineMod = (await import(pathToFileURL(baselinePath).href)) as TMod
    const baselineReport = runLawSuite(options.createSuite(baselineMod), {
      runs,
      seed,
    })
    if (!baselineReport.passed) {
      const reasons = baselineReport.failures
        .map((f) => `${f.name}: ${f.message}`)
        .join('; ')
      throw new Error(`Baseline suite failed before mutation: ${reasons}`)
    }

    const gaps: Mutant[] = []
    let killed = 0

    for (let i = 0; i < mutants.length; i += 1) {
      const mutant = mutants[i]!
      const mutatedSource = applyMutant(source, mutant)
      const mutantFile = join(tempDir, `mutant-${i}.mjs`)
      writeFileSync(mutantFile, transpileToJs(mutatedSource), 'utf8')

      let mutantKilled = false
      try {
        const mod = (await import(pathToFileURL(mutantFile).href)) as TMod
        const suite = options.createSuite(mod)
        const report = runLawSuite(suite, { runs, seed })
        if (!report.passed) {
          mutantKilled = true
        }
      } catch {
        mutantKilled = true
      }

      if (mutantKilled) {
        killed += 1
      } else {
        gaps.push(mutant)
      }
    }

    return {
      filePath: options.filePath,
      totalMutants: mutants.length,
      killed,
      survived: gaps.length,
      gaps,
      durationMs: Date.now() - startedAt,
    }
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
}
