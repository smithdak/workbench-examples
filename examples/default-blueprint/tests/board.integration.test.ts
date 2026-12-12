import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createWorkbenchBoard } from '../src/board/engine.js'
import { runBlueprintCycle } from '../src/board/runner.js'
import { startBoardServer, type RunningBoardServer } from '../src/board/server.js'

const cleanupCallbacks: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (cleanupCallbacks.length > 0) {
    const fn = cleanupCallbacks.pop()
    if (fn) {
      await fn()
    }
  }
})

describe('workbench board integration', () => {
  it('enforces idempotent posts/replies, watcher routing, and ClaimedTask leases in memory mode', async () => {
    const board = createWorkbenchBoard({ storage: 'memory' })
    cleanupCallbacks.push(() => board.close())

    const first = board.postThread({
      id: 'req-1',
      channel: 'inbox',
      title: 'How are channels isolated?',
      author: 'alice',
      labels: { 'request.kind': 'question' },
    })
    const duplicate = board.postThread({
      id: 'req-1',
      channel: 'inbox',
      title: 'How are channels isolated?',
      author: 'alice',
      labels: { 'request.kind': 'question' },
    })
    await board.flushWatchers()

    expect(first.created).toBe(true)
    expect(duplicate.created).toBe(false)

    const routed = board.getThread('req-1')
    expect(routed?.labels['workflow.track']).toBe('research')
    expect(routed?.labels['workflow.stage']).toBe('research')

    const messages = board.listMessages('req-1')
    expect(messages).toHaveLength(1)
    expect(messages[0]?.id).toBe('route-req-1')

    const task = board.getTask('task-req-1')
    expect(task?.channel).toBe('research')
    expect(task?.status).toBe('ready')

    const claim1 = board.claimTask('task-req-1', 'worker-a', 30_000)
    expect(() => board.claimTask('task-req-1', 'worker-b')).toThrow()
    claim1.renew(60_000)
    claim1.release()

    const claim2 = board.claimTask('task-req-1', 'worker-b')
    expect(() => claim1.complete('stale')).toThrow()
    const blocked = claim2.block('Need clarification', { kind: 'needs_input' })
    expect(blocked.status).toBe('blocked')

    const unblocked = board.unblockTask('task-req-1')
    expect(unblocked.status).toBe('ready')

    const claim3 = board.claimTask('task-req-1', 'worker-b')
    const completed = claim3.complete('Answered')
    expect(completed.status).toBe('completed')
  })

  it('persists threads, messages, tasks, and events across restarts in sqlite mode', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'workbench-sqlite-'))
    cleanupCallbacks.push(() => {
      rmSync(dataDir, { recursive: true, force: true })
    })

    const boardA = createWorkbenchBoard({ storage: 'sqlite', dataDir })
    const cycle = await runBlueprintCycle(
      boardA,
      {
        id: 'sql-1',
        kind: 'bug',
        title: 'Fix boundary check',
        needsSpec: false,
        hasOpenScoping: false,
      },
      [
        { type: 'triage_complete', needsSpec: false },
        { type: 'record_proof', proofStatus: 'passed', survivingMutants: 0 },
        { type: 'finish_implement', skipReview: true },
        { type: 'human_merge' },
      ],
    )
    expect(cycle.completed).toBe(true)
    await boardA.close()

    const boardB = createWorkbenchBoard({ storage: 'sqlite', dataDir })
    try {
      const persistedThread = boardB.getThread('inbox-sql-1')
      const persistedTask = boardB.getTask('task-inbox-sql-1')
      expect(persistedThread?.labels['workflow.stage']).toBe('end')
      expect(persistedTask?.status).toBe('completed')
      expect(boardB.listThreads('proofs').length).toBeGreaterThanOrEqual(1)
    } finally {
      await boardB.close()
    }
  })

  it('serves interactive HTML UI, REST endpoints, proof runs, and live SSE events', async () => {
    const running: RunningBoardServer = await startBoardServer({
      storage: 'memory',
      port: 0,
      host: '127.0.0.1',
    })
    cleanupCallbacks.push(() => running.close())

    const healthRes = await fetch(`${running.url}/health`)
    expect(healthRes.status).toBe(200)
    const healthJson = (await healthRes.json()) as { ok: boolean; mode: string }
    expect(healthJson.ok).toBe(true)
    expect(healthJson.mode).toBe('memory')

    const htmlRes = await fetch(`${running.url}/`)
    expect(htmlRes.status).toBe(200)
    const html = await htmlRes.text()
    expect(html).toContain('Workbench Board')
    expect(html).toContain('<dialog id="new-request-dialog"')

    // Connect SSE stream and verify live event delivery on seed
    const sseController = new AbortController()
    const sseRes = await fetch(`${running.url}/api/events`, {
      signal: sseController.signal,
    })
    expect(sseRes.status).toBe(200)
    const reader = sseRes.body!.getReader()
    const decoder = new TextDecoder()

    const seedRes = await fetch(`${running.url}/api/demo/seed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    expect(seedRes.status).toBe(200)

    let sseBuffer = ''
    for (let i = 0; i < 6; i += 1) {
      const { value, done } = await reader.read()
      if (done) break
      sseBuffer += decoder.decode(value, { stream: true })
      if (sseBuffer.includes('data:')) break
    }
    sseController.abort()
    expect(sseBuffer).toContain('data:')

    const proofRes = await fetch(`${running.url}/api/proofs/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ threadId: 'demo-research-1' }),
    })
    expect(proofRes.status).toBe(200)
    const proofJson = (await proofRes.json()) as {
      report: { passed: boolean; counts: { totalChecks: number } }
    }
    expect(proofJson.report.passed).toBe(true)
    expect(proofJson.report.counts.totalChecks).toBeGreaterThan(100)

    const snapRes = await fetch(`${running.url}/api/snapshot`)
    expect(snapRes.status).toBe(200)
    const snapJson = (await snapRes.json()) as {
      snapshot: { threads: unknown[]; tasks: unknown[] }
      blueprint: { validation: { valid: boolean } }
    }
    expect(snapJson.blueprint.validation.valid).toBe(true)
    expect(snapJson.snapshot.threads.length).toBeGreaterThanOrEqual(2)
    expect(snapJson.snapshot.tasks.length).toBeGreaterThanOrEqual(2)
  })
})
