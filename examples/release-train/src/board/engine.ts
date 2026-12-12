import { randomUUID } from 'node:crypto'
import {
  canCompleteRelease,
  classifyRelease,
  projectReleaseLabels,
  transitionRelease,
} from '../blueprint/router.js'
import type {
  ProofStatus,
  ReleaseGate,
  ReleaseKind,
  ReleaseOutcome,
  ReleaseRequest,
  ReleaseStage,
  ReleaseState,
  ReleaseTrack,
} from '../blueprint/types.js'
import { MemoryBoardStore, SqliteBoardStore, type BoardStore } from './store.js'
import type {
  ApplyReleaseOutput,
  BoardEvent,
  BoardOptions,
  BoardSnapshot,
  BoardStorageMode,
  BoardTask,
  BoardWatcher,
  ChannelName,
  ClaimedTask,
  ProofRunSummary,
  ReleaseBoard,
  Thread,
  ThreadMessage,
} from './types.js'

const ALL_CHANNELS: ChannelName[] = ['releases', 'rollouts', 'audits', 'proofs']

export function resolveStorageMode(options?: BoardOptions): BoardStorageMode {
  if (options?.storage !== undefined) {
    return options.storage
  }
  const envStorage = process.env.WORKBENCH_STORAGE?.trim().toLowerCase()
  if (envStorage === 'memory' || envStorage === 'sqlite') {
    return envStorage
  }
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
    return 'memory'
  }
  return 'sqlite'
}

function parseReleaseFromThread(thread: Thread): ReleaseRequest {
  const rawKind = thread.labels['release.kind']
  const kind: ReleaseKind =
    rawKind === 'minor' || rawKind === 'major' || rawKind === 'hotfix'
      ? rawKind
      : 'minor'
  return {
    id: thread.labels['release.id'] ?? thread.id,
    version: thread.labels['release.version'] ?? thread.title,
    kind,
    duringFreeze: thread.labels['release.during_freeze'] === 'true',
  }
}

export function parseReleaseStateFromLabels(
  labels: Record<string, string>,
): ReleaseState | null {
  const track = labels['release.track'] as ReleaseTrack | undefined
  const stage = labels['release.stage'] as ReleaseStage | undefined
  const kind = labels['release.kind'] as ReleaseKind | undefined
  if (!track || !stage || !kind) {
    return null
  }
  const rawGate = labels['release.gate']
  const activeGate: ReleaseGate | null =
    rawGate === 'hotfix_approval' ||
    rawGate === 'prod_signoff' ||
    rawGate === 'rollback_review'
      ? rawGate
      : null
  const rawOutcome = labels['release.outcome']
  const outcome: ReleaseOutcome =
    rawOutcome === 'shipped' ||
    rawOutcome === 'rolled_back' ||
    rawOutcome === 'in_progress'
      ? rawOutcome
      : 'in_progress'
  const rawProof = labels['proof.status']
  const proofStatus: ProofStatus =
    rawProof === 'passed' || rawProof === 'failed' || rawProof === 'not_run'
      ? rawProof
      : 'not_run'
  const rawMutants = Number(labels['proof.mutants'] ?? '0')
  return {
    track,
    stage,
    kind,
    activeGate,
    requiresFreezeSignoff: labels['release.freeze_signoff'] === 'true',
    canaryHealthy: labels['release.canary_healthy'] === 'true',
    outcome,
    proofStatus,
    survivingMutants:
      Number.isInteger(rawMutants) && rawMutants >= 0 ? rawMutants : 0,
  }
}

export function createReleaseBoard(options?: BoardOptions): ReleaseBoard {
  const mode = resolveStorageMode(options)
  const dataDir =
    options?.dataDir ?? process.env.WORKBENCH_DATA_DIR ?? '.workbench'
  const store: BoardStore =
    mode === 'memory' ? new MemoryBoardStore() : new SqliteBoardStore(dataDir)

  const listeners = new Set<(event: BoardEvent) => void>()
  const pendingWatchers = new Set<Promise<void>>()
  let latestProof: ProofRunSummary | null = null

  const watchers: Record<string, BoardWatcher> = {
    release_router: {
      channel: 'releases',
      eventTypes: ['thread.created'],
      run: (event, board) => {
        if (!event.threadId) return
        const root = board.getThread(event.threadId)
        if (!root) return

        const req = parseReleaseFromThread(root)
        const initialState = classifyRelease(req)
        const labels = projectReleaseLabels(initialState)
        board.setLabels(root.id, labels)

        board.reply({
          id: `route-${root.id}`,
          threadId: root.id,
          author: 'release-manager',
          body: `Classified ${initialState.kind} -> track=${initialState.track}, stage=${initialState.stage}, gate=${initialState.activeGate ?? 'none'}`,
        })

        board.createTask({
          id: `task-${root.id}`,
          channel: 'rollouts',
          threadId: root.id,
          title: root.title,
          assignee:
            initialState.track === 'hotfix' ? 'release-manager' : 'deployer',
          labels,
        })

        if (initialState.activeGate === 'hotfix_approval') {
          const task = board.getTask(`task-${root.id}`)
          if (task && task.status === 'ready') {
            board
              .claimTask(task.id, 'release-manager')
              .block('Hotfix requires release-manager approval.', {
                kind: 'awaiting_approval',
              })
          }
        }
      },
    },
    ...(options?.watchers ?? {}),
  }

  function emit(
    type: BoardEvent['type'],
    channel: ChannelName,
    threadId: string | null,
    taskId: string | null,
    payload: Record<string, unknown>,
  ): BoardEvent {
    const event = store.appendEvent({
      type,
      channel,
      threadId,
      taskId,
      payload,
      createdAt: new Date().toISOString(),
    })

    for (const listener of listeners) {
      try {
        listener(event)
      } catch {
        // Isolate subscriber errors.
      }
    }

    for (const watcher of Object.values(watchers)) {
      if (
        watcher.channel === event.channel &&
        watcher.eventTypes.includes(event.type)
      ) {
        const res = watcher.run(event, boardApi)
        if (res instanceof Promise) {
          const tracked = res.finally(() => pendingWatchers.delete(tracked))
          pendingWatchers.add(tracked)
        }
      }
    }
    return event
  }

  function assertValidLease(taskId: string, leaseToken: string): BoardTask {
    const task = store.getTask(taskId)
    if (!task || task.status !== 'claimed' || task.leaseToken !== leaseToken) {
      throw new Error(`Invalid or stale lease for task ${taskId}`)
    }
    return task
  }

  const boardApi: ReleaseBoard = {
    mode,

    postThread(input) {
      const id = input.id ?? `thr-${randomUUID().slice(0, 8)}`
      const existing = store.getThread(id)
      if (existing) return { thread: existing, created: false }
      const now = new Date().toISOString()
      const thread: Thread = {
        id,
        channel: input.channel,
        title: input.title,
        body: input.body ?? '',
        author: input.author,
        labels: { ...(input.labels ?? {}) },
        createdAt: now,
        updatedAt: now,
      }
      store.insertThread(thread)
      emit('thread.created', thread.channel, thread.id, null, {
        title: thread.title,
      })
      return { thread: store.getThread(thread.id) ?? thread, created: true }
    },

    getThread: (id) => store.getThread(id),
    listThreads: (channel) => store.listThreads(channel),

    reply(input) {
      const thread = store.getThread(input.threadId)
      if (!thread) throw new Error(`Thread not found: ${input.threadId}`)
      const id = input.id ?? `msg-${randomUUID().slice(0, 8)}`
      const existing = store.getMessage(id)
      if (existing) return { message: existing, created: false }
      const message: ThreadMessage = {
        id,
        threadId: input.threadId,
        author: input.author,
        body: input.body,
        createdAt: new Date().toISOString(),
      }
      store.insertMessage(message)
      emit('message.posted', thread.channel, thread.id, null, {
        messageId: message.id,
      })
      return { message, created: true }
    },

    listMessages: (threadId) => store.listMessages(threadId),

    setLabels(threadId, set, remove = []) {
      const thread = store.getThread(threadId)
      if (!thread) throw new Error(`Thread not found: ${threadId}`)
      const next = { ...thread.labels, ...set }
      for (const key of remove) delete next[key]
      const updated = store.updateThreadLabels(
        threadId,
        next,
        new Date().toISOString(),
      )
      if (!updated) throw new Error(`Thread not found: ${threadId}`)
      emit('labels.updated', updated.channel, updated.id, null, {
        labels: updated.labels,
      })
      return updated
    },

    createTask(input) {
      const id = input.id ?? `task-${randomUUID().slice(0, 8)}`
      const existing = store.getTask(id)
      if (existing) return { task: existing, created: false }
      const now = new Date().toISOString()
      const task: BoardTask = {
        id,
        channel: input.channel,
        threadId: input.threadId,
        title: input.title,
        status: 'ready',
        assignee: input.assignee ?? null,
        leaseToken: null,
        leaseExpiresAt: null,
        blockKind: null,
        blockReason: null,
        result: null,
        labels: { ...(input.labels ?? {}) },
        createdAt: now,
        updatedAt: now,
      }
      store.insertTask(task)
      emit('task.created', task.channel, task.threadId, task.id, {
        title: task.title,
      })
      return { task, created: true }
    },

    getTask: (id) => store.getTask(id),
    listTasks: (channel) => store.listTasks(channel),

    claimTask(taskId, workerId, leaseMs = 60_000): ClaimedTask {
      const task = store.getTask(taskId)
      if (!task) throw new Error(`Task not found: ${taskId}`)
      const expired =
        task.status === 'claimed' &&
        task.leaseExpiresAt !== null &&
        Date.parse(task.leaseExpiresAt) <= Date.now()
      if (task.status !== 'ready' && !expired) {
        throw new Error(`Task ${taskId} cannot be claimed (${task.status})`)
      }
      const now = new Date()
      const leaseToken = randomUUID()
      const claimed: BoardTask = {
        ...task,
        status: 'claimed',
        assignee: workerId,
        leaseToken,
        leaseExpiresAt: new Date(now.getTime() + leaseMs).toISOString(),
        blockKind: null,
        blockReason: null,
        updatedAt: now.toISOString(),
      }
      store.updateTask(claimed)
      emit('task.updated', claimed.channel, claimed.threadId, claimed.id, {
        status: claimed.status,
      })

      return {
        get task() {
          return store.getTask(taskId) ?? claimed
        },
        workerId,
        leaseToken,
        renew(nextMs = 60_000) {
          const cur = assertValidLease(taskId, leaseToken)
          const updated: BoardTask = {
            ...cur,
            leaseExpiresAt: new Date(Date.now() + nextMs).toISOString(),
            updatedAt: new Date().toISOString(),
          }
          store.updateTask(updated)
          emit('task.updated', updated.channel, updated.threadId, updated.id, {
            renewed: true,
          })
          return updated
        },
        release() {
          const cur = assertValidLease(taskId, leaseToken)
          const updated: BoardTask = {
            ...cur,
            status: 'ready',
            leaseToken: null,
            leaseExpiresAt: null,
            updatedAt: new Date().toISOString(),
          }
          store.updateTask(updated)
          emit('task.updated', updated.channel, updated.threadId, updated.id, {
            status: updated.status,
          })
          return updated
        },
        block(reason, blockOptions) {
          const cur = assertValidLease(taskId, leaseToken)
          const updated: BoardTask = {
            ...cur,
            status: 'blocked',
            leaseToken: null,
            leaseExpiresAt: null,
            blockKind: blockOptions.kind,
            blockReason: reason,
            updatedAt: new Date().toISOString(),
          }
          store.updateTask(updated)
          emit('task.updated', updated.channel, updated.threadId, updated.id, {
            status: updated.status,
            reason,
          })
          return updated
        },
        complete(result) {
          const cur = assertValidLease(taskId, leaseToken)
          const updated: BoardTask = {
            ...cur,
            status: 'completed',
            leaseToken: null,
            leaseExpiresAt: null,
            blockKind: null,
            blockReason: null,
            result: result ?? 'completed',
            updatedAt: new Date().toISOString(),
          }
          store.updateTask(updated)
          emit('task.updated', updated.channel, updated.threadId, updated.id, {
            status: updated.status,
          })
          return updated
        },
        fail(reason) {
          const cur = assertValidLease(taskId, leaseToken)
          const updated: BoardTask = {
            ...cur,
            status: 'failed',
            leaseToken: null,
            leaseExpiresAt: null,
            result: reason,
            updatedAt: new Date().toISOString(),
          }
          store.updateTask(updated)
          emit('task.updated', updated.channel, updated.threadId, updated.id, {
            status: updated.status,
          })
          return updated
        },
      }
    },

    unblockTask(taskId) {
      const task = store.getTask(taskId)
      if (!task) throw new Error(`Task not found: ${taskId}`)
      if (task.status !== 'blocked') return task
      const updated: BoardTask = {
        ...task,
        status: 'ready',
        blockKind: null,
        blockReason: null,
        updatedAt: new Date().toISOString(),
      }
      store.updateTask(updated)
      emit('task.updated', updated.channel, updated.threadId, updated.id, {
        status: updated.status,
      })
      return updated
    },

    getReleaseState(threadId) {
      const thread = store.getThread(threadId)
      return thread ? parseReleaseStateFromLabels(thread.labels) : null
    },

    applyReleaseEvent(threadId, event, actor = 'deployer'): ApplyReleaseOutput {
      const thread = store.getThread(threadId)
      if (!thread) throw new Error(`Thread not found: ${threadId}`)
      const current = parseReleaseStateFromLabels(thread.labels)
      if (!current) {
        throw new Error(`Thread ${threadId} has no release state labels`)
      }

      const result = transitionRelease(current, event)
      if (!result.accepted) {
        boardApi.reply({
          threadId,
          author: actor,
          body: `Event "${event.type}" rejected (${result.reason}) at stage=${current.stage}, gate=${current.activeGate ?? 'none'}`,
        })
        return {
          result,
          thread: store.getThread(threadId) ?? thread,
          task: store.getTask(`task-${threadId}`),
        }
      }

      const nextLabels = projectReleaseLabels(result.state)
      const removeKeys =
        result.state.activeGate === null ? ['release.gate'] : []
      const updatedThread = boardApi.setLabels(threadId, nextLabels, removeKeys)

      boardApi.reply({
        threadId,
        author: actor,
        body: `Applied "${event.type}" -> stage=${result.state.stage}, outcome=${result.state.outcome}, gate=${result.state.activeGate ?? 'none'}`,
      })

      if (event.type === 'record_proof') {
        boardApi.postThread({
          channel: 'proofs',
          title: `Release proof for ${thread.title}`,
          body: `thread=${threadId}, status=${result.state.proofStatus}, survivingMutants=${result.state.survivingMutants}`,
          author: 'qa-auditor',
          labels: {
            'proof.thread': threadId,
            'proof.status': result.state.proofStatus,
            'proof.mutants': String(result.state.survivingMutants),
          },
        })
      }

      if (
        result.state.stage === 'end' &&
        (result.state.outcome === 'shipped' ||
          result.state.outcome === 'rolled_back')
      ) {
        boardApi.postThread({
          channel: 'audits',
          title: `Audit: ${thread.title} (${result.state.outcome})`,
          body: `track=${result.state.track}, outcome=${result.state.outcome}`,
          author: 'qa-auditor',
          labels: {
            'audit.thread': threadId,
            'release.outcome': result.state.outcome,
          },
        })
      }

      const linkedTask = store.getTask(`task-${threadId}`)
      let finalTask = linkedTask
      if (linkedTask) {
        const synced: BoardTask = {
          ...linkedTask,
          labels: { ...linkedTask.labels, ...nextLabels },
          updatedAt: new Date().toISOString(),
        }
        if (result.state.activeGate === null) {
          delete synced.labels['release.gate']
        }
        store.updateTask(synced)

        if (canCompleteRelease(result.state)) {
          if (synced.status === 'blocked') {
            boardApi.unblockTask(synced.id)
          }
          const ready = store.getTask(synced.id)
          if (ready && ready.status === 'ready') {
            finalTask = boardApi
              .claimTask(ready.id, actor)
              .complete(`Outcome=${result.state.outcome}`)
          }
        } else if (result.state.activeGate !== null) {
          const reason = `Waiting on gate "${result.state.activeGate}"`
          if (synced.status === 'ready') {
            finalTask = boardApi
              .claimTask(synced.id, actor)
              .block(reason, { kind: 'awaiting_approval' })
          }
        } else if (synced.status === 'blocked') {
          finalTask = boardApi.unblockTask(synced.id)
        } else {
          finalTask = synced
        }
      }

      return { result, thread: updatedThread, task: finalTask }
    },

    recordProofSummary(summary) {
      latestProof = summary
      emit('proof.recorded', 'proofs', null, null, {
        suiteId: summary.suiteId,
        passed: summary.passed,
        totalChecks: summary.totalChecks,
      })
    },

    getLatestProofSummary: () => latestProof,

    snapshot(): BoardSnapshot {
      const threads = store.listThreads()
      const messagesByThread: Record<string, ThreadMessage[]> = {}
      for (const thread of threads) {
        messagesByThread[thread.id] = store.listMessages(thread.id)
      }
      return {
        mode,
        channels: [...ALL_CHANNELS],
        threads,
        messagesByThread,
        tasks: store.listTasks(),
        recentEvents: store.listEvents(60),
        latestProof,
      }
    },

    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    async flushWatchers() {
      while (pendingWatchers.size > 0) {
        await Promise.all(Array.from(pendingWatchers))
      }
    },

    async close() {
      await boardApi.flushWatchers()
      listeners.clear()
      store.close()
    },
  }

  return boardApi
}
