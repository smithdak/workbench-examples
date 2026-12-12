import { randomUUID } from 'node:crypto'
import {
  canCloseIncident,
  classifyAlert,
  projectIncidentLabels,
  transitionIncident,
} from '../blueprint/router.js'
import type {
  IncidentAlert,
  IncidentGate,
  IncidentStage,
  IncidentState,
  IncidentTrack,
  ProofStatus,
  Severity,
} from '../blueprint/types.js'
import { MemoryBoardStore, SqliteBoardStore, type BoardStore } from './store.js'
import type {
  ApplyIncidentOutput,
  BoardEvent,
  BoardOptions,
  BoardSnapshot,
  BoardStorageMode,
  BoardTask,
  BoardWatcher,
  ChannelName,
  ClaimedTask,
  IncidentBoard,
  ProofRunSummary,
  Thread,
  ThreadMessage,
} from './types.js'

const ALL_CHANNELS: ChannelName[] = [
  'alerts',
  'incidents',
  'postmortems',
  'proofs',
]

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

function parseAlertFromThread(thread: Thread): IncidentAlert {
  const rawSeverity = thread.labels['alert.severity']
  const severity: Severity =
    rawSeverity === 'sev1' ||
    rawSeverity === 'sev2' ||
    rawSeverity === 'sev3' ||
    rawSeverity === 'sev4'
      ? rawSeverity
      : 'sev3'

  return {
    id: thread.labels['alert.id'] ?? thread.id,
    severity,
    title: thread.title,
    customerImpact: thread.labels['alert.customer_impact'] === 'true',
  }
}

export function parseIncidentStateFromLabels(
  labels: Record<string, string>,
): IncidentState | null {
  const track = labels['incident.track'] as IncidentTrack | undefined
  const stage = labels['incident.stage'] as IncidentStage | undefined
  const severity = labels['incident.severity'] as Severity | undefined
  if (!track || !stage || !severity) {
    return null
  }
  const rawGate = labels['incident.gate']
  const activeGate: IncidentGate | null =
    rawGate === 'commander_ack' ||
    rawGate === 'all_clear' ||
    rawGate === 'postmortem_signoff'
      ? rawGate
      : null
  const rawProof = labels['proof.status']
  const proofStatus: ProofStatus =
    rawProof === 'passed' || rawProof === 'failed' || rawProof === 'not_run'
      ? rawProof
      : 'not_run'
  const rawMutants = Number(labels['proof.mutants'] ?? '0')
  return {
    track,
    stage,
    severity,
    activeGate,
    commanderAcked: labels['incident.commander_acked'] === 'true',
    requiresPostmortem: labels['incident.postmortem_required'] === 'true',
    proofStatus,
    survivingMutants:
      Number.isInteger(rawMutants) && rawMutants >= 0 ? rawMutants : 0,
  }
}

export function createIncidentBoard(options?: BoardOptions): IncidentBoard {
  const mode = resolveStorageMode(options)
  const dataDir =
    options?.dataDir ?? process.env.WORKBENCH_DATA_DIR ?? '.workbench'
  const store: BoardStore =
    mode === 'memory' ? new MemoryBoardStore() : new SqliteBoardStore(dataDir)

  const listeners = new Set<(event: BoardEvent) => void>()
  const pendingWatchers = new Set<Promise<void>>()
  let latestProof: ProofRunSummary | null = null

  const watchers: Record<string, BoardWatcher> = {
    alert_router: {
      channel: 'alerts',
      eventTypes: ['thread.created'],
      run: (event, board) => {
        if (!event.threadId) return
        const root = board.getThread(event.threadId)
        if (!root) return

        const alert = parseAlertFromThread(root)
        const initialState = classifyAlert(alert)
        const labels = {
          ...projectIncidentLabels(initialState),
          'incident.commander_acked': String(initialState.commanderAcked),
        }
        board.setLabels(root.id, labels)

        board.reply({
          id: `route-${root.id}`,
          threadId: root.id,
          author: 'responder',
          body: `Triaged ${initialState.severity} -> track=${initialState.track}, stage=${initialState.stage}, gate=${initialState.activeGate ?? 'none'}`,
        })

        const taskChannel: ChannelName =
          initialState.track === 'noise' ? 'alerts' : 'incidents'
        const assignee =
          initialState.track === 'noise' ? 'responder' : 'commander'

        board.createTask({
          id: `task-${root.id}`,
          channel: taskChannel,
          threadId: root.id,
          title: root.title,
          assignee,
          labels,
        })

        if (initialState.activeGate === 'commander_ack') {
          const task = board.getTask(`task-${root.id}`)
          if (task && task.status === 'ready') {
            const claim = board.claimTask(task.id, 'responder')
            claim.block('Waiting on commander acknowledgement.', {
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

  const boardApi: IncidentBoard = {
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
            result: result ?? 'resolved',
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

    getIncidentState(threadId) {
      const thread = store.getThread(threadId)
      return thread ? parseIncidentStateFromLabels(thread.labels) : null
    },

    applyIncidentEvent(threadId, event, actor = 'responder'): ApplyIncidentOutput {
      const thread = store.getThread(threadId)
      if (!thread) throw new Error(`Thread not found: ${threadId}`)
      const current = parseIncidentStateFromLabels(thread.labels)
      if (!current) {
        throw new Error(`Thread ${threadId} has no incident state labels`)
      }

      const result = transitionIncident(current, event)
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

      const nextLabels: Record<string, string> = {
        ...projectIncidentLabels(result.state),
        'incident.commander_acked': String(result.state.commanderAcked),
      }
      const removeKeys =
        result.state.activeGate === null ? ['incident.gate'] : []
      const updatedThread = boardApi.setLabels(threadId, nextLabels, removeKeys)

      boardApi.reply({
        threadId,
        author: actor,
        body: `Applied "${event.type}" -> stage=${result.state.stage}, gate=${result.state.activeGate ?? 'none'}, proof=${result.state.proofStatus}(${result.state.survivingMutants})`,
      })

      if (event.type === 'record_proof') {
        boardApi.postThread({
          channel: 'proofs',
          title: `Recovery proof for ${thread.title}`,
          body: `thread=${threadId}, status=${result.state.proofStatus}, survivingMutants=${result.state.survivingMutants}`,
          author: actor,
          labels: {
            'proof.thread': threadId,
            'proof.status': result.state.proofStatus,
            'proof.mutants': String(result.state.survivingMutants),
          },
        })
      }

      if (event.type === 'submit_postmortem') {
        boardApi.postThread({
          channel: 'postmortems',
          title: `Postmortem: ${thread.title}`,
          body: `Drafted postmortem for incident ${threadId} awaiting commander signoff.`,
          author: 'scribe',
          labels: { 'postmortem.thread': threadId },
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
          delete synced.labels['incident.gate']
        }
        store.updateTask(synced)

        if (canCloseIncident(result.state)) {
          if (synced.status === 'blocked') {
            boardApi.unblockTask(synced.id)
          }
          const ready = store.getTask(synced.id)
          if (ready && ready.status === 'ready') {
            finalTask = boardApi
              .claimTask(ready.id, actor)
              .complete(`Closed at stage=${result.state.stage}`)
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
