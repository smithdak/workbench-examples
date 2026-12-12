import {
  createRouterLawSuite,
  createWorkbenchBoard,
  runBlueprintCycle,
  runLawSuite,
} from '../dist/index.js'

const board = createWorkbenchBoard({ storage: 'memory' })

try {
  // 1. Bounded question -> research -> end
  const researchCycle = await runBlueprintCycle(
    board,
    {
      id: 'demo-q1',
      kind: 'question',
      title: 'How are thread labels projected onto board tasks?',
      needsSpec: false,
      hasOpenScoping: false,
    },
    [{ type: 'resolve_research' }],
    'researcher',
  )

  // 2. Real behavioral proof run
  const proofReport = runLawSuite(createRouterLawSuite(), {
    runs: 120,
    seed: 20261212,
  })
  if (!proofReport.passed) {
    throw new Error('Proof suite failed during demo workflow')
  }

  // 3. Full feature lifecycle with scoping, spec approval, proof gate block,
  //    review revision proof reset, re-verification, and human handoff merge.
  const workCycle = await runBlueprintCycle(
    board,
    {
      id: 'demo-f1',
      kind: 'feature',
      title: 'Add deterministic board replay export',
      needsSpec: true,
      hasOpenScoping: true,
    },
    [
      { type: 'resolve_scoping' },
      { type: 'submit_spec' },
      { type: 'approve_spec' },
      { type: 'finish_implement' }, // rejected: proof_required
      {
        type: 'record_proof',
        proofStatus: 'passed',
        survivingMutants: 0,
      },
      { type: 'finish_implement', skipReview: false },
      { type: 'review_verdict', reviewVerdict: 'revision_needed' },
      { type: 'finish_implement' }, // rejected again: revision reset proof
      {
        type: 'record_proof',
        proofStatus: 'passed',
        survivingMutants: 0,
      },
      { type: 'finish_implement', skipReview: false },
      { type: 'review_verdict', reviewVerdict: 'approved' },
      { type: 'human_merge' },
    ],
    'builder',
  )

  if (!researchCycle.completed || !workCycle.completed) {
    throw new Error('Expected both demo cycles to reach completion')
  }
  if (workCycle.rejectedEvents.length !== 2) {
    throw new Error(
      `Expected 2 rejected unverified transitions, saw ${workCycle.rejectedEvents.length}`,
    )
  }

  const snap = board.snapshot()
  console.log(
    `Workflow demo OK: ${snap.threads.length} threads, ${snap.tasks.length} tasks, ${proofReport.counts.totalChecks} proof checks passed, 2 gate rejections enforced.`,
  )
} finally {
  await board.close()
}
