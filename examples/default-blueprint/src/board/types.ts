import type { TransitionEvent, TransitionResult, WorkState } from '../blueprint/types.js'

export type ChannelName = 'inbox' | 'research' | 'work' | 'proofs'

export type BoardStorageMode = 'memory' | 'sqlite'

export interface Thread {
  id: string
  channel: ChannelName
  title: string
  body: string
  author: string
  labels: Record<string, string>
  createdAt: string
  updatedAt: string
}

export interface ThreadMessage {
  id: string
  threadId: string
  author: string
  body: string
  createdAt: string
}

export type TaskStatus = 'ready' | 'claimed' | 'blocked' | 'completed' | 'failed'

export type TaskBlockKind = 'needs_input' | 'awaiting_approval'

export interface BoardTask {
  id: string
  channel: ChannelName
  threadId: string
  title: string
  status: TaskStatus
  assignee: string | null
  leaseToken: string | null
  leaseExpiresAt: string | null
  blockKind: TaskBlockKind | null
  blockReason: string | null
  result: string | null
  labels: Record<string, string>
  createdAt: string
  updatedAt: string
}

export interface ClaimedTask {
  readonly task: BoardTask
  readonly workerId: string
  readonly leaseToken: string
  renew(leaseMs?: number): BoardTask
  release(): BoardTask
  block(reason: string, options: { kind: TaskBlockKind }): BoardTask
  complete(result?: string): BoardTask
  fail(reason: string): BoardTask
}

export type BoardEventType =
  | 'thread.created'
  | 'message.posted'
  | 'labels.updated'
  | 'task.created'
  | 'task.updated'
  | 'proof.recorded'

export interface BoardEvent {
  seq: number
  type: BoardEventType
  channel: ChannelName
  threadId: string | null
  taskId: string | null
  payload: Record<string, unknown>
  createdAt: string
}

export interface BoardWatcher {
  channel: ChannelName
  eventTypes: BoardEventType[]
  run(event: BoardEvent, board: WorkbenchBoard): void | Promise<void>
}

export interface BoardOptions {
  storage?: BoardStorageMode
  dataDir?: string
  watchers?: Record<string, BoardWatcher>
}

export interface ProofRunSummary {
  suiteId: string
  passed: boolean
  seed: number
  totalChecks: number
  failuresCount: number
  ranAt: string
  details?: string
}

export interface BoardSnapshot {
  mode: BoardStorageMode
  channels: ChannelName[]
  threads: Thread[]
  messagesByThread: Record<string, ThreadMessage[]>
  tasks: BoardTask[]
  recentEvents: BoardEvent[]
  latestProof: ProofRunSummary | null
}

export interface PostThreadInput {
  id?: string
  channel: ChannelName
  title: string
  body?: string
  author: string
  labels?: Record<string, string>
}

export interface PostReplyInput {
  id?: string
  threadId: string
  author: string
  body: string
}

export interface CreateTaskInput {
  id?: string
  channel: ChannelName
  threadId: string
  title: string
  assignee?: string
  labels?: Record<string, string>
}

export interface ApplyWorkflowOutput {
  result: TransitionResult
  thread: Thread
  task: BoardTask | null
}

export interface WorkbenchBoard {
  readonly mode: BoardStorageMode
  postThread(input: PostThreadInput): { thread: Thread; created: boolean }
  getThread(threadId: string): Thread | null
  listThreads(channel?: ChannelName): Thread[]
  reply(input: PostReplyInput): { message: ThreadMessage; created: boolean }
  listMessages(threadId: string): ThreadMessage[]
  setLabels(
    threadId: string,
    set: Record<string, string>,
    remove?: string[],
  ): Thread
  createTask(input: CreateTaskInput): { task: BoardTask; created: boolean }
  getTask(taskId: string): BoardTask | null
  listTasks(channel?: ChannelName): BoardTask[]
  claimTask(taskId: string, workerId: string, leaseMs?: number): ClaimedTask
  unblockTask(taskId: string): BoardTask
  getThreadState(threadId: string): WorkState | null
  applyWorkflowEvent(
    threadId: string,
    event: TransitionEvent,
    actor?: string,
  ): ApplyWorkflowOutput
  recordProofSummary(summary: ProofRunSummary): void
  getLatestProofSummary(): ProofRunSummary | null
  listEvents(limit?: number): BoardEvent[]
  snapshot(): BoardSnapshot
  subscribe(listener: (event: BoardEvent) => void): () => void
  flushWatchers(): Promise<void>
  close(): Promise<void>
}
