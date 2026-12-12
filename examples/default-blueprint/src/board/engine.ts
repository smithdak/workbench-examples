import { randomUUID } from 'node:crypto'
import {
  canComplete,
  classifyRequest,
  projectLabels,
  transitionState,
} from '../blueprint/router.js'
import type {
  GateKind,
  ProofStatus,
  RequestKind,
  ReviewVerdict,
  Stage,
  Track,
  TransitionEvent,
  WorkRequest,
  WorkState,
} from '../blueprint/types.js'
import { MemoryBoardStore, SqliteBoardStore, type BoardStore } from './store.js'
import type {
  ApplyWorkflowOutput,
  BoardEvent,
  BoardOptions,
  BoardSnapshot,
  BoardStorageMode,
  BoardTask,
  BoardWatcher,
  ChannelName,
  ClaimedTask,
  CreateTaskInput,
  PostReplyInput,
  PostThreadInput,
  ProofRunSummary,
  TaskBlockKind,
  Thread,
  ThreadMessage,
  WorkbenchBoard,
} from './types.js'

const ALL_CHANNELS: ChannelName[] = ['inbox', 'research', 'work', 'proofs']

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

function parseWorkRequestFromThread(thread: Thread): WorkRequest {
  const labels = thread.labels
  const rawKind = labels['request.kind']
  const kind: RequestKind =
    rawKind === 'question' ||
    rawKind === 'bug' ||
    rawKind === 'feature' ||
    rawKind === 'review'
      ? rawKind
      : thread.title.trim().endsWith('?')
        ? 'question'
        : 'feature'

  const rawPr = labels['request.pr']?.trim()
  const parsedPr = rawPr ? Number(rawPr) : Number.NaN
  const existingPrNumber =
    Number.isInteger(parsedPr) && parsedPr >= 1 ? parsedPr : undefined

  return {
    id: labels['request.id'] ?? thread.id,
    kind,
    title: thread.title,
    needsSpec: labels['request.needs_spec'] === 'true',
    hasOpenScoping: labels['request.has_open_scoping'] === 'true',
    ...(existingPrNumber !== undefined ? { existingPrNumber } : {}),
  }
}

export function parseStateFromLabels(
  labels: Record<string, string>,
): WorkState | null {
  const track = labels['workflow.track'] as Track | undefined
  const stage = labels['workflow.stage'] as Stage | undefined
  if (!track || !stage) {
    return null
  }
  const rawGate = labels['workflow.gate']
  const activeGate: GateKind | null =
    rawGate === 'scoping' || rawGate === 'approval' || rawGate === 'handoff'
      ? rawGate
      : null
  const rawProof = labels['proof.status']
  const proofStatus: ProofStatus =
    rawProof === 'passed' || rawProof === 'failed' || rawProof === 'not_run'
      ? rawProof
      : 'not_run'
  const rawMutants = Number(labels['proof.mutants'] ?? '0')
  const survivingMutants =
    Number.isInteger(rawMutants) && rawMutants >= 0 ? rawMutants : 0
  const rawVerdict = labels['workflow.review_verdict']
  const reviewVerdict: ReviewVerdict =
    rawVerdict === 'approved' ||
    rawVerdict === 'revision_needed' ||
    rawVerdict === 'changes_waived'
      ? rawVerdict
      : 'pending'

  return {
    track,
    stage,
    activeGate,
    specApproved: labels['workflow.spec_approved'] === 'true',
    reviewVerdict,
    proofStatus,
    survivingMutants,
  }
}

export function createWorkbenchBoard(options?: BoardOptions): WorkbenchBoard {
  const mode = resolveStorageMode(options)
  const dataDir =
    options?.dataDir ?? process.env.WORKBENCH_DATA_DIR ?? '.workbench'
  const store: BoardStore =
    mode === 'memory' ? new MemoryBoardStore() : new SqliteBoardStore(dataDir)

  const listeners = new Set<(event: BoardEvent) => void>()
  const pendingWatchers = new Set<Promise<void>>()
  let latestProof: ProofRunSummary | null = null

  const watchers: Record<string, BoardWatcher> = {
    inbox_router: {
      channel: 'inbox',
      eventTypes: ['thread.created'],
      run: (event, board) => {
        if (!event.threadId) return
        const root = board.getThread(event.threadId)
        if (!root) return

        const request = parseWorkRequestFromThread(root)
        const initialState = classifyRequest(request)
        const labels = {
          ...projectLabels(initialState),
          'workflow.spec_approved': String(initialState.specApproved),
          'workflow.review_verdict': initialState.reviewVerdict,
        }
        board.setLabels(root.id, labels)

        board.reply({
          id: `route-${root.id}`,
          threadId: root.id,
          author: 'coordinator',
          body: `Routed request -> track=${initialState.track}, stage=${initialState.stage}, gate=${initialState.activeGate ?? 'none'}`,
        })

        const taskChannel: ChannelName =
          initialState.track === 'research' ? 'research' : 'work'
        const assignee =
          initialState.track === 'research' ? 'researcher' : 'builder'

        board.createTask({
          id: `task-${root.id}`,
          channel: taskChannel,
          threadId: root.id,
          title: root.title,
          assignee,
          labels,
        })

        if (initialState.activeGate === 'scoping') {
          const task = board.getTask(`task-${root.id}`)
          if (task && task.status === 'ready') {
            const claim = board.claimTask(task.id, 'coordinator')
            claim.block('Open scoping questions must be resolved first.', {
              kind: 'needs_input',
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
        // Isolate subscriber errors from board state mutations.
      }
    }

    for (const watcher of Object.values(watchers)) {
      if (
        watcher.channel === event.channel &&
        watcher.eventTypes.includes(event.type)
      ) {
        const maybePromise = watcher.run(event, boardApi)
        if (maybePromise instanceof Promise) {
          const tracked = maybePromise.finally(() => {
            pendingWatchers.delete(tracked)
          })
          pendingWatchers.add(tracked)
        }
      }
    }

    return event
  }

  function assertValidLease(taskId: string, leaseToken: string): BoardTask {
    const task = store.getTask(taskId)
    if (!task) {
      throw new Error(`Task not found: ${taskId}`)
    }
    if (task.status !== 'claimed' || task.leaseToken !== leaseToken) {
      throw new Error(`Stale or invalid lease for task ${taskId}`)
    }
    return task
  }

  const boardApi: WorkbenchBoard = {
    mode,

    postThread(input: PostThreadInput) {
      const id = input.id ?? `thr-${randomUUID().slice(0, 8)}`
      const existing = store.getThread(id)
      if (existing) {
        return { thread: existing, created: false }
      }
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
        author: thread.author,
      })
      const refreshed = store.getThread(thread.id) ?? thread
      return { thread: refreshed, created: true }
    },

    getThread(threadId: string) {
      return store.getThread(threadId)
    },

    listThreads(channel?: ChannelName) {
      return store.listThreads(channel)
    },

    reply(input: PostReplyInput) {
      const thread = store.getThread(input.threadId)
      if (!thread) {
        throw new Error(`Thread not found: ${input.threadId}`)
      }
      const id = input.id ?? `msg-${randomUUID().slice(0, 8)}`
      const existing = store.getMessage(id)
      if (existing) {
        return { message: existing, created: false }
      }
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
        author: message.author,
      })
      return { message, created: true }
    },

    listMessages(threadId: string) {
      return store.listMessages(threadId)
    },

    setLabels(threadId: string, set: Record<string, string>, remove: string[] = []) {
      const thread = store.getThread(threadId)
      if (!thread) {
        throw new Error(`Thread not found: ${threadId}`)
      }
      const nextLabels = { ...thread.labels, ...set }
      for (const key of remove) {
        delete nextLabels[key]
      }
      const updated = store.updateThreadLabels(
        threadId,
        nextLabels,
        new Date().toISOString(),
      )
      if (!updated) {
        throw new Error(`Thread not found: ${threadId}`)
      }
      emit('labels.updated', updated.channel, updated.id, null, {
        labels: updated.labels,
      })
      return updated
    },

    createTask(input: CreateTaskInput) {
      const id = input.id ?? `task-${randomUUID().slice(0, 8)}`
      const existing = store.getTask(id)
      if (existing) {
        return { task: existing, created: false }
      }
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
        assignee: task.assignee,
      })
      return { task, created: true }
    },

    getTask(taskId: string) {
      return store.getTask(taskId)
    },

    listTasks(channel?: ChannelName) {
      return store.listTasks(channel)
    },

    claimTask(taskId: string, workerId: string, leaseMs = 60_000): ClaimedTask {
      const task = store.getTask(taskId)
      if (!task) {
        throw new Error(`Task not found: ${taskId}`)
      }
      const expired =
        task.status === 'claimed' &&
        task.leaseExpiresAt !== null &&
        Date.parse(task.leaseExpiresAt) <= Date.now()
      if (task.status !== 'ready' && !expired) {
        throw new Error(
          `Task ${taskId} cannot be claimed in status "${task.status}"`,
        )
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
        assignee: workerId,
      })

      return {
        get task() {
          return store.getTask(taskId) ?? claimed
        },
        workerId,
        leaseToken,

        renew(nextLeaseMs = 60_000) {
          const current = assertValidLease(taskId, leaseToken)
          const updated: BoardTask = {
            ...current,
            leaseExpiresAt: new Date(Date.now() + nextLeaseMs).toISOString(),
            updatedAt: new Date().toISOString(),
          }
          store.updateTask(updated)
          emit('task.updated', updated.channel, updated.threadId, updated.id, {
            status: updated.status,
            renewed: true,
          })
          return updated
        },

        release() {
          const current = assertValidLease(taskId, leaseToken)
          const updated: BoardTask = {
            ...current,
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

        block(reason: string, blockOptions: { kind: TaskBlockKind }) {
          const current = assertValidLease(taskId, leaseToken)
          const updated: BoardTask = {
            ...current,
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
            blockKind: blockOptions.kind,
            reason,
          })
          return updated
        },

        complete(result?: string) {
          const current = assertValidLease(taskId, leaseToken)
          const updated: BoardTask = {
            ...current,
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
            result: updated.result,
          })
          return updated
        },

        fail(reason: string) {
          const current = assertValidLease(taskId, leaseToken)
          const updated: BoardTask = {
            ...current,
            status: 'failed',
            leaseToken: null,
            leaseExpiresAt: null,
            result: reason,
            updatedAt: new Date().toISOString(),
          }
          store.updateTask(updated)
          emit('task.updated', updated.channel, updated.threadId, updated.id, {
            status: updated.status,
            reason,
          })
          return updated
        },
      }
    },

    unblockTask(taskId: string) {
      const task = store.getTask(taskId)
      if (!task) {
        throw new Error(`Task not found: ${taskId}`)
      }
      if (task.status !== 'blocked') {
        return task
      }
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

    getThreadState(threadId: string) {
      const thread = store.getThread(threadId)
      if (!thread) {
        return null
      }
      return parseStateFromLabels(thread.labels)
    },

    applyWorkflowEvent(
      threadId: string,
      event: TransitionEvent,
      actor = 'builder',
    ): ApplyWorkflowOutput {
      const thread = store.getThread(threadId)
      if (!thread) {
        throw new Error(`Thread not found: ${threadId}`)
      }
      const currentState = parseStateFromLabels(thread.labels)
      if (!currentState) {
        throw new Error(`Thread ${threadId} does not carry workflow state labels`)
      }

      const result = transitionState(currentState, event)
      if (!result.accepted) {
        boardApi.reply({
          threadId,
          author: actor,
          body: `Transition "${event.type}" rejected (${result.reason}) at stage=${currentState.stage}, gate=${currentState.activeGate ?? 'none'}`,
        })
        const linkedTask = store.getTask(`task-${threadId}`)
        return {
          result,
          thread: store.getThread(threadId) ?? thread,
          task: linkedTask,
        }
      }

      const nextLabels: Record<string, string> = {
        ...projectLabels(result.state),
        'workflow.spec_approved': String(result.state.specApproved),
        'workflow.review_verdict': result.state.reviewVerdict,
      }
      const removeKeys =
        result.state.activeGate === null ? ['workflow.gate'] : []
      const updatedThread = boardApi.setLabels(threadId, nextLabels, removeKeys)

      boardApi.reply({
        threadId,
        author: actor,
        body: `Applied "${event.type}" -> track=${result.state.track}, stage=${result.state.stage}, gate=${result.state.activeGate ?? 'none'}, proof=${result.state.proofStatus}(${result.state.survivingMutants})`,
      })

      if (event.type === 'record_proof') {
        boardApi.postThread({
          channel: 'proofs',
          title: `Proof for ${thread.title}`,
          body: `thread=${threadId}, status=${result.state.proofStatus}, survivingMutants=${result.state.survivingMutants}`,
          author: actor,
          labels: {
            'proof.thread': threadId,
            'proof.status': result.state.proofStatus,
            'proof.mutants': String(result.state.survivingMutants),
          },
        })
      }

      const linkedTask = store.getTask(`task-${threadId}`)
      let finalTask = linkedTask
      if (linkedTask) {
        const refreshedTask: BoardTask = {
          ...linkedTask,
          labels: { ...linkedTask.labels, ...nextLabels },
          updatedAt: new Date().toISOString(),
        }
        if (result.state.activeGate === null) {
          delete refreshedTask.labels['workflow.gate']
        }
        store.updateTask(refreshedTask)

        if (canComplete(result.state)) {
          if (refreshedTask.status === 'blocked') {
            boardApi.unblockTask(refreshedTask.id)
          }
          const latest = store.getTask(refreshedTask.id)
          if (latest && latest.status === 'ready') {
            const claim = boardApi.claimTask(latest.id, actor)
            finalTask = claim.complete(`Completed at stage=${result.state.stage}`)
          } else if (latest && latest.status === 'claimed') {
            finalTask = {
              ...latest,
              status: 'completed',
              leaseToken: null,
              leaseExpiresAt: null,
              result: `Completed at stage=${result.state.stage}`,
              updatedAt: new Date().toISOString(),
            }
            store.updateTask(finalTask)
          }
        } else if (result.state.activeGate !== null) {
          const kind: TaskBlockKind =
            result.state.activeGate === 'scoping'
              ? 'needs_input'
              : 'awaiting_approval'
          const blockReason = `Waiting on human gate "${result.state.activeGate}"`
          if (refreshedTask.status === 'ready') {
            const claim = boardApi.claimTask(refreshedTask.id, actor)
            finalTask = claim.block(blockReason, { kind })
          } else if (refreshedTask.status === 'claimed') {
            finalTask = {
              ...refreshedTask,
              status: 'blocked',
              leaseToken: null,
              leaseExpiresAt: null,
              blockKind: kind,
              blockReason,
              updatedAt: new Date().toISOString(),
            }
            store.updateTask(finalTask)
          }
        } else if (refreshedTask.status === 'blocked') {
          finalTask = boardApi.unblockTask(refreshedTask.id)
        } else {
          finalTask = refreshedTask
        }
      }

      return {
        result,
        thread: updatedThread,
        task: finalTask,
      }
    },

    recordProofSummary(summary: ProofRunSummary) {
      latestProof = summary
      emit('proof.recorded', 'proofs', null, null, {
        suiteId: summary.suiteId,
        passed: summary.passed,
        totalChecks: summary.totalChecks,
        failuresCount: summary.failuresCount,
      })
    },

    getLatestProofSummary() {
      return latestProof
    },

    listEvents(limit = 100) {
      return store.listEvents(limit)
    },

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

    subscribe(listener: (event: BoardEvent) => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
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
