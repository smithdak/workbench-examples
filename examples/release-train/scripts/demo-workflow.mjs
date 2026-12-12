import {
  createReleaseBoard,
  createReleaseLawSuite,
  runLawSuite,
  runReleaseCycle,
} from '../dist/index.js'

const board = createReleaseBoard({ storage: 'memory' })

try {
  const proofReport = runLawSuite(createReleaseLawSuite(), {
    runs: 120,
    seed: 20261212,
  })
  if (!proofReport.passed) throw new Error('Release law suite failed')

  const minorCycle = await runReleaseCycle(
    board,
    {
      id: 'demo-minor',
      version: 'v2.4.0',
      kind: 'minor',
      duringFreeze: false,
    },
    [
      { type: 'deploy_staging' },
      { type: 'start_canary' }, // rejected: proof_required
      { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
      { type: 'start_canary' },
      { type: 'promote_to_prod' }, // rejected: canary_unhealthy
      { type: 'record_canary_health', canaryHealthy: true },
      { type: 'promote_to_prod' },
      { type: 'finalize_release' },
    ],
    'deployer',
  )

  const hotfixRollbackCycle = await runReleaseCycle(
    board,
    {
      id: 'demo-hotfix',
      version: 'v2.4.1',
      kind: 'hotfix',
      duringFreeze: true,
    },
    [
      { type: 'approve_hotfix' },
      { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
      { type: 'start_canary' },
      { type: 'record_canary_health', canaryHealthy: false },
      { type: 'confirm_rollback' },
    ],
    'release-manager',
  )

  if (!minorCycle.completed || !hotfixRollbackCycle.completed) {
    throw new Error('Expected both release demo cycles to finish cleanly')
  }
  if (minorCycle.finalState.outcome !== 'shipped') {
    throw new Error('Expected minor release to be shipped')
  }
  if (hotfixRollbackCycle.finalState.outcome !== 'rolled_back') {
    throw new Error('Expected hotfix release to be rolled_back')
  }
  if (minorCycle.rejectedEvents.length !== 2) {
    throw new Error(
      `Expected 2 rejected events, saw ${minorCycle.rejectedEvents.length}`,
    )
  }

  const snap = board.snapshot()
  console.log(
    `Release demo OK: ${snap.threads.length} threads, ${snap.tasks.length} tasks, ${proofReport.counts.totalChecks} proof checks passed, 2 gate rejections enforced.`,
  )
} finally {
  await board.close()
}
