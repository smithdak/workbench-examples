import {
  createIncidentBoard,
  createIncidentLawSuite,
  runIncidentCycle,
  runLawSuite,
} from '../dist/index.js'

const board = createIncidentBoard({ storage: 'memory' })

try {
  const noiseCycle = await runIncidentCycle(
    board,
    {
      id: 'demo-noise',
      severity: 'sev4',
      title: 'Transient canary health probe',
      customerImpact: false,
    },
    [{ type: 'dismiss_noise' }],
    'responder',
  )

  const proofReport = runLawSuite(createIncidentLawSuite(), {
    runs: 120,
    seed: 20261212,
  })
  if (!proofReport.passed) throw new Error('Incident law suite failed')

  const sev1Cycle = await runIncidentCycle(
    board,
    {
      id: 'demo-sev1',
      severity: 'sev1',
      title: 'Primary database unreachable',
      customerImpact: true,
    },
    [
      { type: 'ack_commander' },
      { type: 'begin_mitigation' },
      { type: 'propose_all_clear' }, // rejected: proof_required
      { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
      { type: 'propose_all_clear' },
      { type: 'reopen_mitigation' },
      { type: 'propose_all_clear' }, // rejected: reopen reset proof
      { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
      { type: 'propose_all_clear' },
      { type: 'confirm_all_clear' },
      { type: 'submit_postmortem' },
      { type: 'approve_postmortem' },
    ],
    'commander',
  )

  if (!noiseCycle.closed || !sev1Cycle.closed) {
    throw new Error('Expected both demo incident cycles to close cleanly')
  }
  if (sev1Cycle.rejectedEvents.length !== 2) {
    throw new Error(
      `Expected 2 rejected all-clear attempts, saw ${sev1Cycle.rejectedEvents.length}`,
    )
  }

  const snap = board.snapshot()
  console.log(
    `Incident demo OK: ${snap.threads.length} threads, ${snap.tasks.length} tasks, ${proofReport.counts.totalChecks} proof checks passed, 2 gate rejections enforced.`,
  )
} finally {
  await board.close()
}
