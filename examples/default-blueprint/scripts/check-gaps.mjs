import { resolve } from 'node:path'
import { runMutationGapCheck } from '../dist/verifier/gaps.js'
import { createRouterLawSuite } from '../dist/verifier/router-laws.js'

const seed = Number(process.env.VERIFY_SEED ?? '20261212')
const targetFile = resolve(process.cwd(), 'src/blueprint/router.ts')

const report = await runMutationGapCheck({
  filePath: targetFile,
  createSuite: (mod) => createRouterLawSuite(mod),
  runs: 60,
  seed: Number.isFinite(seed) ? seed : 20261212,
})

console.log(
  `Mutation Gap Check (${report.filePath}): ${report.killed}/${report.totalMutants} mutants killed, ${report.survived} surviving gaps (${report.durationMs}ms).`,
)

if (report.survived > 0) {
  console.error('Surviving mutants (gaps):')
  for (const gap of report.gaps) {
    console.error(
      `  - [${gap.id}] ${gap.filePath}:${gap.line}:${gap.column} (${gap.kind}) "${gap.original}" -> "${gap.replacement}"`,
    )
  }
  process.exitCode = 1
}
