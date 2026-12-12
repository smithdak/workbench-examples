import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createReleaseBoard } from '../src/board/engine.js'
import { runReleaseCycle } from '../src/board/runner.js'
import { startReleaseBoardServer } from '../src/board/server.js'

const cleanups: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop()
    if (fn) await fn()
  }
})

describe('release-train board integration', () => {
  it('persists major freeze release and rollback audit in sqlite mode', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'release-sqlite-'))
    cleanups.push(() => rmSync(dataDir, { recursive: true, force: true }))

    const board = createReleaseBoard({ storage: 'sqlite', dataDir })
    const cycle = await runReleaseCycle(board, {
      id: 'rel-1',
      version: 'v3.0.0',
      kind: 'major',
      duringFreeze: true,
    }, [
      { type: 'deploy_staging' },
      { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
      { type: 'start_canary' },
      { type: 'record_canary_health', canaryHealthy: true },
      { type: 'promote_to_prod' },
      { type: 'approve_prod' },
      { type: 'finalize_release' },
    ])

    expect(cycle.completed).toBe(true)
    expect(cycle.finalState.outcome).toBe('shipped')
    expect(board.listThreads('audits')).toHaveLength(1)
    expect(board.listThreads('proofs')).toHaveLength(1)
    await board.close()
  })

  it('serves release-train UI, REST API, and SSE stream', async () => {
    const srv = await startReleaseBoardServer({
      storage: 'memory',
      port: 0,
      host: '127.0.0.1',
    })
    cleanups.push(() => srv.close())

    const html = await (await fetch(`${srv.url}/`)).text()
    expect(html).toContain('Release Train Workbench')

    const seedRes = await fetch(`${srv.url}/api/demo/seed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    expect(seedRes.status).toBe(200)

    const proofRes = await fetch(`${srv.url}/api/proofs/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ threadId: 'demo-rel-minor' }),
    })
    expect(proofRes.status).toBe(200)
    const json = (await proofRes.json()) as { report: { passed: boolean } }
    expect(json.report.passed).toBe(true)
  })
})
