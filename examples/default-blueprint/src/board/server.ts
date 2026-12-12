import {
  createServer,
  type IncomingMessage,
  type RequestListener,
  type Server,
  type ServerResponse,
} from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadAndValidateBlueprint } from '../blueprint/validator.js'
import type { TransitionEvent } from '../blueprint/types.js'
import { runLawSuite } from '../verifier/laws.js'
import { createRouterLawSuite } from '../verifier/router-laws.js'
import { createWorkbenchBoard } from './engine.js'
import type {
  BoardEvent,
  BoardOptions,
  ChannelName,
  TaskBlockKind,
  WorkbenchBoard,
} from './types.js'
import { renderBoardHtml } from './ui.js'

export interface RunningBoardServer {
  board: WorkbenchBoard
  server: Server
  url: string
  close(): Promise<void>
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
): void {
  res.statusCode = statusCode
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}

function sendHtml(res: ServerResponse, statusCode: number, html: string): void {
  res.statusCode = statusCode
  res.setHeader('content-type', 'text/html; charset=utf-8')
  res.end(html)
}

async function readJsonBody(
  req: IncomingMessage,
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) {
    return {}
  }
  const parsed = JSON.parse(raw) as unknown
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Request body must be a JSON object')
  }
  return parsed as Record<string, unknown>
}

export function createBoardHttpHandler(
  board: WorkbenchBoard,
  options?: { blueprintDir?: string; title?: string },
): RequestListener {
  const blueprintDir = options?.blueprintDir ?? resolve(process.cwd(), 'blueprint')
  const html = renderBoardHtml({ title: options?.title })
  const sseClients = new Set<ServerResponse>()

  board.subscribe((event: BoardEvent) => {
    const line = `data: ${JSON.stringify(event)}\n\n`
    for (const client of sseClients) {
      try {
        client.write(line)
      } catch {
        sseClients.delete(client)
      }
    }
  })

  return (req, res) => {
    void (async () => {
      const host = req.headers.host || '127.0.0.1'
      const url = new URL(req.url ?? '/', `http://${host}`)
      const method = (req.method ?? 'GET').toUpperCase()
      const path = url.pathname

      if (method === 'GET' && path === '/') {
        sendHtml(res, 200, html)
        return
      }

      if (method === 'GET' && path === '/health') {
        const snap = board.snapshot()
        sendJson(res, 200, {
          ok: true,
          mode: board.mode,
          stats: {
            threads: snap.threads.length,
            tasks: snap.tasks.length,
            events: snap.recentEvents.length,
          },
        })
        return
      }

      if (method === 'GET' && path === '/api/events') {
        res.statusCode = 200
        res.setHeader('content-type', 'text/event-stream; charset=utf-8')
        res.setHeader('cache-control', 'no-cache')
        res.setHeader('connection', 'keep-alive')
        res.write(': connected\n\n')
        sseClients.add(res)
        const heartbeat = setInterval(() => {
          try {
            res.write(': heartbeat\n\n')
          } catch {
            clearInterval(heartbeat)
            sseClients.delete(res)
          }
        }, 15_000)
        req.on('close', () => {
          clearInterval(heartbeat)
          sseClients.delete(res)
        })
        return
      }

      if (method === 'GET' && path === '/api/blueprint') {
        sendJson(res, 200, loadAndValidateBlueprint(blueprintDir))
        return
      }

      if (method === 'GET' && path === '/api/snapshot') {
        sendJson(res, 200, {
          snapshot: board.snapshot(),
          blueprint: loadAndValidateBlueprint(blueprintDir),
        })
        return
      }

      if (method === 'GET' && path === '/api/threads') {
        const channel = url.searchParams.get('channel') as ChannelName | null
        sendJson(res, 200, {
          threads: board.listThreads(channel ?? undefined),
        })
        return
      }

      if (method === 'POST' && path === '/api/threads') {
        const body = await readJsonBody(req)
        const title = String(body.title ?? '').trim()
        if (!title) {
          sendJson(res, 400, { error: 'invalid_input', message: 'title is required' })
          return
        }
        const channel = (body.channel as ChannelName | undefined) ?? 'inbox'
        const created = board.postThread({
          ...(typeof body.id === 'string' ? { id: body.id } : {}),
          channel,
          title,
          body: typeof body.body === 'string' ? body.body : '',
          author: typeof body.author === 'string' ? body.author : 'api',
          labels:
            typeof body.labels === 'object' && body.labels !== null
              ? (body.labels as Record<string, string>)
              : {},
        })
        await board.flushWatchers()
        sendJson(res, created.created ? 201 : 200, created)
        return
      }

      const threadMatch = path.match(/^\/api\/threads\/([^/]+)$/)
      if (method === 'GET' && threadMatch) {
        const threadId = decodeURIComponent(threadMatch[1]!)
        const thread = board.getThread(threadId)
        if (!thread) {
          sendJson(res, 404, { error: 'not_found', threadId })
          return
        }
        sendJson(res, 200, {
          thread,
          messages: board.listMessages(threadId),
          state: board.getThreadState(threadId),
        })
        return
      }

      const replyMatch = path.match(/^\/api\/threads\/([^/]+)\/replies$/)
      if (method === 'POST' && replyMatch) {
        const threadId = decodeURIComponent(replyMatch[1]!)
        const body = await readJsonBody(req)
        const text = String(body.body ?? '').trim()
        if (!text) {
          sendJson(res, 400, { error: 'invalid_input', message: 'body is required' })
          return
        }
        const out = board.reply({
          ...(typeof body.id === 'string' ? { id: body.id } : {}),
          threadId,
          author: typeof body.author === 'string' ? body.author : 'api',
          body: text,
        })
        sendJson(res, out.created ? 201 : 200, out)
        return
      }

      const eventMatch = path.match(/^\/api\/threads\/([^/]+)\/events$/)
      if (method === 'POST' && eventMatch) {
        const threadId = decodeURIComponent(eventMatch[1]!)
        const body = await readJsonBody(req)
        const event = body.event as TransitionEvent | undefined
        if (!event || typeof event.type !== 'string') {
          sendJson(res, 400, {
            error: 'invalid_input',
            message: 'event.type is required',
          })
          return
        }
        const out = board.applyWorkflowEvent(
          threadId,
          event,
          typeof body.actor === 'string' ? body.actor : 'api',
        )
        sendJson(res, 200, out)
        return
      }

      if (method === 'GET' && path === '/api/tasks') {
        const channel = url.searchParams.get('channel') as ChannelName | null
        sendJson(res, 200, { tasks: board.listTasks(channel ?? undefined) })
        return
      }

      if (method === 'POST' && path === '/api/tasks') {
        const body = await readJsonBody(req)
        const title = String(body.title ?? '').trim()
        const threadId = String(body.threadId ?? '').trim()
        if (!title || !threadId) {
          sendJson(res, 400, {
            error: 'invalid_input',
            message: 'title and threadId are required',
          })
          return
        }
        const out = board.createTask({
          ...(typeof body.id === 'string' ? { id: body.id } : {}),
          channel: (body.channel as ChannelName | undefined) ?? 'work',
          threadId,
          title,
          ...(typeof body.assignee === 'string' ? { assignee: body.assignee } : {}),
        })
        sendJson(res, out.created ? 201 : 200, out)
        return
      }

      const taskActionMatch = path.match(
        /^\/api\/tasks\/([^/]+)\/(unblock|claim|release|block|complete|fail)$/,
      )
      if (method === 'POST' && taskActionMatch) {
        const taskId = decodeURIComponent(taskActionMatch[1]!)
        const action = taskActionMatch[2]!
        const body = await readJsonBody(req)
        const workerId =
          typeof body.workerId === 'string' ? body.workerId : 'api-worker'

        if (action === 'unblock') {
          sendJson(res, 200, { task: board.unblockTask(taskId) })
          return
        }
        if (action === 'claim') {
          const claim = board.claimTask(taskId, workerId)
          sendJson(res, 200, {
            task: claim.task,
            leaseToken: claim.leaseToken,
          })
          return
        }

        const existing = board.getTask(taskId)
        if (!existing) {
          sendJson(res, 404, { error: 'not_found', taskId })
          return
        }
        const claim =
          existing.status === 'ready'
            ? board.claimTask(taskId, workerId)
            : null
        if (!claim) {
          sendJson(res, 409, {
            error: 'invalid_task_state',
            message: `Task ${taskId} is in status "${existing.status}"`,
          })
          return
        }

        if (action === 'release') {
          sendJson(res, 200, { task: claim.release() })
          return
        }
        if (action === 'block') {
          const kind =
            (body.kind as TaskBlockKind | undefined) ?? 'needs_input'
          const reason =
            typeof body.reason === 'string'
              ? body.reason
              : 'Blocked via API'
          sendJson(res, 200, { task: claim.block(reason, { kind }) })
          return
        }
        if (action === 'complete') {
          sendJson(res, 200, {
            task: claim.complete(
              typeof body.result === 'string' ? body.result : undefined,
            ),
          })
          return
        }
        if (action === 'fail') {
          sendJson(res, 200, {
            task: claim.fail(
              typeof body.reason === 'string' ? body.reason : 'Failed via API',
            ),
          })
          return
        }
      }

      if (method === 'POST' && path === '/api/proofs/run') {
        const body = await readJsonBody(req)
        const seed =
          typeof body.seed === 'number' ? body.seed : 20261212
        const report = runLawSuite(createRouterLawSuite(), {
          runs: 150,
          seed,
        })
        board.recordProofSummary({
          suiteId: report.suiteId,
          passed: report.passed,
          seed: report.seed,
          totalChecks: report.counts.totalChecks,
          failuresCount: report.failures.length,
          ranAt: new Date().toISOString(),
        })

        const threadId =
          typeof body.threadId === 'string' ? body.threadId : null
        let threadUpdate: unknown = null
        if (threadId && board.getThread(threadId)) {
          threadUpdate = board.applyWorkflowEvent(
            threadId,
            {
              type: 'record_proof',
              proofStatus: report.passed ? 'passed' : 'failed',
              survivingMutants: report.passed ? 0 : report.failures.length,
            },
            'proof-runner',
          )
        } else {
          board.postThread({
            id: `proof-${report.seed}-${report.counts.totalChecks}`,
            channel: 'proofs',
            title: `Law Suite ${report.passed ? 'PASSED' : 'FAILED'} (${report.counts.totalChecks} checks)`,
            body: `suite=${report.suiteId}, seed=${report.seed}, failures=${report.failures.length}`,
            author: 'proof-runner',
            labels: {
              'proof.status': report.passed ? 'passed' : 'failed',
              'proof.mutants': String(report.failures.length),
            },
          })
        }

        sendJson(res, 200, { report, threadUpdate })
        return
      }

      if (method === 'POST' && path === '/api/demo/seed') {
        board.postThread({
          id: 'demo-research-1',
          channel: 'inbox',
          title: 'How does the board isolate channels and leases?',
          body: 'Sample bounded question routed automatically to the research track.',
          author: 'demo-user',
          labels: {
            'request.id': 'demo-research-1',
            'request.kind': 'question',
            'request.needs_spec': 'false',
            'request.has_open_scoping': 'false',
          },
        })
        board.postThread({
          id: 'demo-feature-1',
          channel: 'inbox',
          title: 'Add webhook retry exponential backoff',
          body: 'Sample feature requiring scoping resolution, spec approval, proof verification, and handoff.',
          author: 'demo-user',
          labels: {
            'request.id': 'demo-feature-1',
            'request.kind': 'feature',
            'request.needs_spec': 'true',
            'request.has_open_scoping': 'true',
          },
        })
        await board.flushWatchers()
        sendJson(res, 200, { ok: true, snapshot: board.snapshot() })
        return
      }

      sendJson(res, 404, { error: 'not_found', path })
    })().catch((error: unknown) => {
      if (!res.headersSent) {
        sendJson(res, 500, {
          error: 'internal_error',
          message: error instanceof Error ? error.message : String(error),
        })
      } else {
        res.end()
      }
    })
  }
}

export async function startBoardServer(
  options?: BoardOptions & {
    port?: number
    host?: string
    blueprintDir?: string
    title?: string
  },
): Promise<RunningBoardServer> {
  const board = createWorkbenchBoard(options)
  const handler = createBoardHttpHandler(board, {
    blueprintDir: options?.blueprintDir,
    title: options?.title,
  })
  const server = createServer(handler)
  const rawPort = process.env.PORT?.trim()
  const port = options?.port ?? (rawPort ? Number(rawPort) : 4100)
  const host = options?.host ?? process.env.HOST?.trim() ?? '127.0.0.1'

  try {
    await new Promise<void>((resolveListen, rejectListen) => {
      server.once('error', rejectListen)
      server.listen(port, host, () => resolveListen())
    })
  } catch (error) {
    await board.close()
    throw error
  }

  const address = server.address() as AddressInfo
  return {
    board,
    server,
    url: `http://${host}:${address.port}`,
    async close() {
      await new Promise<void>((resolveClose) => {
        server.close(() => resolveClose())
      })
      await board.close()
    },
  }
}

const entry = process.argv[1]
if (entry !== undefined && import.meta.url === pathToFileURL(resolve(entry)).href) {
  let activeServer: RunningBoardServer | null = null
  let shuttingDown = false

  const closeRunning = (running: RunningBoardServer): void => {
    running.server.closeAllConnections?.()
    void running
      .close()
      .then(() => {
        process.exit(0)
      })
      .catch((error: unknown) => {
        console.error('Failed to close board server cleanly:', error)
        process.exit(1)
      })
  }

  const handleSignal = (signal: NodeJS.Signals): void => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    console.log(`\nReceived ${signal}, shutting down Workbench Board...`)
    if (activeServer !== null) {
      closeRunning(activeServer)
    }
  }

  const onSigint = (): void => handleSignal('SIGINT')
  const onSigterm = (): void => handleSignal('SIGTERM')
  process.on('SIGINT', onSigint)
  process.on('SIGTERM', onSigterm)

  startBoardServer()
    .then((running) => {
      if (shuttingDown) {
        closeRunning(running)
        return
      }
      activeServer = running
      console.log(
        `Workbench Board listening at ${running.url} (storage=${running.board.mode})`,
      )
      console.log('Press Ctrl+C to stop.')
    })
    .catch((error: unknown) => {
      process.off('SIGINT', onSigint)
      process.off('SIGTERM', onSigterm)
      console.error('Failed to start board server:', error)
      process.exitCode = 1
    })
}
