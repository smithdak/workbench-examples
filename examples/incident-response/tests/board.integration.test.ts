import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createIncidentBoard } from '../src/board/engine.js'
import { runIncidentCycle } from '../src/board/runner.js'
import { startIncidentBoardServer } from '../src/board/server.js'

const cleanups: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop()
    if (fn) await fn()
  }
})

describe('incident-response board integration', () => {
  it('persists full sev1 lifecycle in sqlite mode and enforces proof gate', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'incident-sqlite-'))
    cleanups.push(() => rmSync(dataDir, { recursive: true, force: true }))

    const board = createIncidentBoard({ storage: 'sqlite', dataDir })
    const cycle = await runIncidentCycle(
      board,
      {
        id: 'inc-1',
        severity: 'sev1',
        title: 'API gateway 503',
        customerImpact: true,
      },
      [
        { type: 'ack_commander' },
        { type: 'begin_mitigation' },
        { type: 'propose_all_clear' },
        { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
        { type: 'propose_all_clear' },
        { type: 'confirm_all_clear' },
        { type: 'submit_postmortem' },
        { type: 'approve_postmortem' },
      ],
    )
    expect(cycle.closed).toBe(true)
    expect(cycle.rejectedEvents).toHaveLength(1)
    expect(cycle.rejectedEvents[0]?.reason).toBe('proof_required')
    expect(board.listThreads('postmortems')).toHaveLength(1)
    expect(board.listThreads('proofs')).toHaveLength(1)
    await board.close()
  })

  it('serves incident UI, REST API, and SSE stream', async () => {
    const srv = await startIncidentBoardServer({
      storage: 'memory',
      port: 0,
      host: '127.0.0.1',
    })
    cleanups.push(() => srv.close())

    const html = await (await fetch(`${srv.url}/`)).text()
    expect(html).toContain('Incident Response Workbench')

    const seedRes = await fetch(`${srv.url}/api/demo/seed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    expect(seedRes.status).toBe(200)

    const proofRes = await fetch(`${srv.url}/api/proofs/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ threadId: 'demo-sev1-db' }),
    })
    expect(proofRes.status).toBe(200)
    const json = (await proofRes.json()) as { report: { passed: boolean } }
    expect(json.report.passed).toBe(true)
  })
})
