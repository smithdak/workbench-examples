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
import type { ReleaseEvent } from '../blueprint/types.js'
import { loadAndValidateBlueprint } from '../blueprint/validator.js'
import { runLawSuite } from '../verifier/laws.js'
import { createReleaseLawSuite } from '../verifier/router-laws.js'
import { createReleaseBoard } from './engine.js'
import type { BoardEvent, BoardOptions, ChannelName, ReleaseBoard } from './types.js'
import { renderReleaseBoardHtml } from './ui.js'

export interface RunningBoardServer {
  board: ReleaseBoard
  server: Server
  url: string
  close(): Promise<void>
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}

function sendHtml(res: ServerResponse, status: number, html: string): void {
  res.statusCode = status
  res.setHeader('content-type', 'text/html; charset=utf-8')
  res.end(html)
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  const parsed = JSON.parse(raw) as unknown
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Request body must be a JSON object')
  }
  return parsed as Record<string, unknown>
}

export function createReleaseHttpHandler(
  board: ReleaseBoard,
  options?: { blueprintDir?: string; title?: string },
): RequestListener {
  const blueprintDir = options?.blueprintDir ?? resolve(process.cwd(), 'blueprint')
  const html = renderReleaseBoardHtml({ title: options?.title })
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
          stats: { threads: snap.threads.length, tasks: snap.tasks.length },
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
        const hb = setInterval(() => {
          try {
            res.write(': heartbeat\n\n')
          } catch {
            clearInterval(hb)
            sseClients.delete(res)
          }
        }, 15_000)
        req.on('close', () => {
          clearInterval(hb)
          sseClients.delete(res)
        })
        return
      }
      if (method === 'GET' && path === '/api/snapshot') {
        sendJson(res, 200, {
          snapshot: board.snapshot(),
          blueprint: loadAndValidateBlueprint(blueprintDir),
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
        const created = board.postThread({
          ...(typeof body.id === 'string' ? { id: body.id } : {}),
          channel: (body.channel as ChannelName | undefined) ?? 'releases',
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

      const eventMatch = path.match(/^\/api\/threads\/([^/]+)\/events$/)
      if (method === 'POST' && eventMatch) {
        const threadId = decodeURIComponent(eventMatch[1]!)
        const body = await readJsonBody(req)
        const event = body.event as ReleaseEvent | undefined
        if (!event || typeof event.type !== 'string') {
          sendJson(res, 400, { error: 'invalid_input', message: 'event.type is required' })
          return
        }
        const out = board.applyReleaseEvent(
          threadId,
          event,
          typeof body.actor === 'string' ? body.actor : 'api',
        )
        sendJson(res, 200, out)
        return
      }

      if (method === 'POST' && path === '/api/proofs/run') {
        const body = await readJsonBody(req)
        const seed = typeof body.seed === 'number' ? body.seed : 20261212
        const report = runLawSuite(createReleaseLawSuite(), { runs: 150, seed })
        board.recordProofSummary({
          suiteId: report.suiteId,
          passed: report.passed,
          seed: report.seed,
          totalChecks: report.counts.totalChecks,
          failuresCount: report.failures.length,
          ranAt: new Date().toISOString(),
        })
        const threadId = typeof body.threadId === 'string' ? body.threadId : null
        let threadUpdate: unknown = null
        if (threadId && board.getThread(threadId)) {
          threadUpdate = board.applyReleaseEvent(
            threadId,
            {
              type: 'record_proof',
              proofStatus: report.passed ? 'passed' : 'failed',
              survivingMutants: report.passed ? 0 : report.failures.length,
            },
            'qa-auditor',
          )
        }
        sendJson(res, 200, { report, threadUpdate })
        return
      }

      if (method === 'POST' && path === '/api/demo/seed') {
        board.postThread({
          id: 'demo-rel-minor',
          channel: 'releases',
          title: 'Release v2.4.0 (minor)',
          body: 'Standard release candidate.',
          author: 'release-manager',
          labels: {
            'release.id': 'demo-rel-minor',
            'release.version': 'v2.4.0',
            'release.kind': 'minor',
            'release.during_freeze': 'false',
          },
        })
        board.postThread({
          id: 'demo-rel-hotfix',
          channel: 'releases',
          title: 'Release v2.4.1 (hotfix)',
          body: 'Urgent patch requiring hotfix approval and canary proof.',
          author: 'release-manager',
          labels: {
            'release.id': 'demo-rel-hotfix',
            'release.version': 'v2.4.1',
            'release.kind': 'hotfix',
            'release.during_freeze': 'true',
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

export async function startReleaseBoardServer(
  options?: BoardOptions & {
    port?: number
    host?: string
    blueprintDir?: string
    title?: string
  },
): Promise<RunningBoardServer> {
  const board = createReleaseBoard(options)
  const handler = createReleaseHttpHandler(board, options)
  const server = createServer(handler)
  const rawPort = process.env.PORT?.trim()
  const port = options?.port ?? (rawPort ? Number(rawPort) : 4102)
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
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()))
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
        console.error('Failed to close release board server cleanly:', error)
        process.exit(1)
      })
  }

  const handleSignal = (signal: NodeJS.Signals): void => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    console.log(`\nReceived ${signal}, shutting down Release Train Board...`)
    if (activeServer !== null) {
      closeRunning(activeServer)
    }
  }

  const onSigint = (): void => handleSignal('SIGINT')
  const onSigterm = (): void => handleSignal('SIGTERM')
  process.on('SIGINT', onSigint)
  process.on('SIGTERM', onSigterm)

  startReleaseBoardServer()
    .then((running) => {
      if (shuttingDown) {
        closeRunning(running)
        return
      }
      activeServer = running
      console.log(`Release Train Board listening at ${running.url} (storage=${running.board.mode})`)
      console.log('Press Ctrl+C to stop.')
    })
    .catch((error: unknown) => {
      process.off('SIGINT', onSigint)
      process.off('SIGTERM', onSigterm)
      console.error('Failed to start release board server:', error)
      process.exitCode = 1
    })
}
