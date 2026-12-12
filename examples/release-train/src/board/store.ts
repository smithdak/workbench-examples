import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type {
  BoardEvent,
  BoardEventType,
  BoardTask,
  ChannelName,
  TaskBlockKind,
  TaskStatus,
  Thread,
  ThreadMessage,
} from './types.js'

export interface BoardStore {
  getThread(id: string): Thread | null
  listThreads(channel?: ChannelName): Thread[]
  insertThread(thread: Thread): void
  updateThreadLabels(
    id: string,
    labels: Record<string, string>,
    updatedAt: string,
  ): Thread | null
  getMessage(id: string): ThreadMessage | null
  listMessages(threadId: string): ThreadMessage[]
  insertMessage(message: ThreadMessage): void
  getTask(id: string): BoardTask | null
  listTasks(channel?: ChannelName): BoardTask[]
  insertTask(task: BoardTask): void
  updateTask(task: BoardTask): void
  appendEvent(event: Omit<BoardEvent, 'seq'>): BoardEvent
  listEvents(limit?: number): BoardEvent[]
  close(): void
}

function cloneRecord<T>(value: T): T {
  return structuredClone(value)
}

export class MemoryBoardStore implements BoardStore {
  private readonly threads = new Map<string, Thread>()
  private readonly messages = new Map<string, ThreadMessage>()
  private readonly tasks = new Map<string, BoardTask>()
  private readonly events: BoardEvent[] = []
  private nextSeq = 1

  getThread(id: string): Thread | null {
    const found = this.threads.get(id)
    return found ? cloneRecord(found) : null
  }

  listThreads(channel?: ChannelName): Thread[] {
    const items = Array.from(this.threads.values()).filter(
      (t) => channel === undefined || t.channel === channel,
    )
    items.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    return items.map(cloneRecord)
  }

  insertThread(thread: Thread): void {
    this.threads.set(thread.id, cloneRecord(thread))
  }

  updateThreadLabels(
    id: string,
    labels: Record<string, string>,
    updatedAt: string,
  ): Thread | null {
    const existing = this.threads.get(id)
    if (!existing) {
      return null
    }
    const updated: Thread = {
      ...existing,
      labels: { ...labels },
      updatedAt,
    }
    this.threads.set(id, updated)
    return cloneRecord(updated)
  }

  getMessage(id: string): ThreadMessage | null {
    const found = this.messages.get(id)
    return found ? cloneRecord(found) : null
  }

  listMessages(threadId: string): ThreadMessage[] {
    const items = Array.from(this.messages.values()).filter(
      (m) => m.threadId === threadId,
    )
    items.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    return items.map(cloneRecord)
  }

  insertMessage(message: ThreadMessage): void {
    this.messages.set(message.id, cloneRecord(message))
  }

  getTask(id: string): BoardTask | null {
    const found = this.tasks.get(id)
    return found ? cloneRecord(found) : null
  }

  listTasks(channel?: ChannelName): BoardTask[] {
    const items = Array.from(this.tasks.values()).filter(
      (t) => channel === undefined || t.channel === channel,
    )
    items.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    return items.map(cloneRecord)
  }

  insertTask(task: BoardTask): void {
    this.tasks.set(task.id, cloneRecord(task))
  }

  updateTask(task: BoardTask): void {
    this.tasks.set(task.id, cloneRecord(task))
  }

  appendEvent(event: Omit<BoardEvent, 'seq'>): BoardEvent {
    const full: BoardEvent = {
      seq: this.nextSeq,
      ...cloneRecord(event),
    }
    this.nextSeq += 1
    this.events.push(full)
    return cloneRecord(full)
  }

  listEvents(limit = 100): BoardEvent[] {
    return this.events.slice(-limit).map(cloneRecord)
  }

  close(): void {
    // Nothing to release in memory mode.
  }
}

function parseJsonRecord(raw: unknown): Record<string, string> {
  if (typeof raw !== 'string') return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {}
    }
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') {
        out[k] = v
      }
    }
    return out
  } catch {
    return {}
  }
}

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string') return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {}
    }
    return { ...(parsed as Record<string, unknown>) }
  } catch {
    return {}
  }
}

function mapThreadRow(row: Record<string, unknown>): Thread {
  return {
    id: String(row.id),
    channel: String(row.channel) as ChannelName,
    title: String(row.title),
    body: String(row.body),
    author: String(row.author),
    labels: parseJsonRecord(row.labels_json),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

function mapMessageRow(row: Record<string, unknown>): ThreadMessage {
  return {
    id: String(row.id),
    threadId: String(row.thread_id),
    author: String(row.author),
    body: String(row.body),
    createdAt: String(row.created_at),
  }
}

function mapTaskRow(row: Record<string, unknown>): BoardTask {
  return {
    id: String(row.id),
    channel: String(row.channel) as ChannelName,
    threadId: String(row.thread_id),
    title: String(row.title),
    status: String(row.status) as TaskStatus,
    assignee: typeof row.assignee === 'string' ? row.assignee : null,
    leaseToken: typeof row.lease_token === 'string' ? row.lease_token : null,
    leaseExpiresAt:
      typeof row.lease_expires_at === 'string' ? row.lease_expires_at : null,
    blockKind:
      typeof row.block_kind === 'string'
        ? (row.block_kind as TaskBlockKind)
        : null,
    blockReason:
      typeof row.block_reason === 'string' ? row.block_reason : null,
    result: typeof row.result === 'string' ? row.result : null,
    labels: parseJsonRecord(row.labels_json),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

function mapEventRow(row: Record<string, unknown>): BoardEvent {
  return {
    seq: Number(row.seq),
    type: String(row.type) as BoardEventType,
    channel: String(row.channel) as ChannelName,
    threadId: typeof row.thread_id === 'string' ? row.thread_id : null,
    taskId: typeof row.task_id === 'string' ? row.task_id : null,
    payload: parseJsonObject(row.payload_json),
    createdAt: String(row.created_at),
  }
}

export class SqliteBoardStore implements BoardStore {
  private readonly db: DatabaseSync

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true })
    const dbPath = join(dataDir, 'board.sqlite')
    this.db = new DatabaseSync(dbPath)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS threads (
        id TEXT PRIMARY KEY,
        channel TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        author TEXT NOT NULL,
        labels_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        thread_id TEXT NOT NULL,
        author TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        channel TEXT NOT NULL,
        thread_id TEXT NOT NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        assignee TEXT,
        lease_token TEXT,
        lease_expires_at TEXT,
        block_kind TEXT,
        block_reason TEXT,
        result TEXT,
        labels_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL,
        channel TEXT NOT NULL,
        thread_id TEXT,
        task_id TEXT,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `)
  }

  getThread(id: string): Thread | null {
    const row = this.db
      .prepare('SELECT * FROM threads WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined
    return row ? mapThreadRow({ ...row }) : null
  }

  listThreads(channel?: ChannelName): Thread[] {
    const rows =
      channel === undefined
        ? (this.db
            .prepare('SELECT * FROM threads ORDER BY created_at ASC, rowid ASC')
            .all() as Record<string, unknown>[])
        : (this.db
            .prepare(
              'SELECT * FROM threads WHERE channel = ? ORDER BY created_at ASC, rowid ASC',
            )
            .all(channel) as Record<string, unknown>[])
    return rows.map((r) => mapThreadRow({ ...r }))
  }

  insertThread(thread: Thread): void {
    this.db
      .prepare(
        `INSERT INTO threads (id, channel, title, body, author, labels_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        thread.id,
        thread.channel,
        thread.title,
        thread.body,
        thread.author,
        JSON.stringify(thread.labels),
        thread.createdAt,
        thread.updatedAt,
      )
  }

  updateThreadLabels(
    id: string,
    labels: Record<string, string>,
    updatedAt: string,
  ): Thread | null {
    const result = this.db
      .prepare('UPDATE threads SET labels_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(labels), updatedAt, id)
    if (result.changes === 0) {
      return null
    }
    return this.getThread(id)
  }

  getMessage(id: string): ThreadMessage | null {
    const row = this.db
      .prepare('SELECT * FROM messages WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined
    return row ? mapMessageRow({ ...row }) : null
  }

  listMessages(threadId: string): ThreadMessage[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM messages WHERE thread_id = ? ORDER BY created_at ASC, rowid ASC',
      )
      .all(threadId) as Record<string, unknown>[]
    return rows.map((r) => mapMessageRow({ ...r }))
  }

  insertMessage(message: ThreadMessage): void {
    this.db
      .prepare(
        `INSERT INTO messages (id, thread_id, author, body, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        message.id,
        message.threadId,
        message.author,
        message.body,
        message.createdAt,
      )
  }

  getTask(id: string): BoardTask | null {
    const row = this.db
      .prepare('SELECT * FROM tasks WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined
    return row ? mapTaskRow({ ...row }) : null
  }

  listTasks(channel?: ChannelName): BoardTask[] {
    const rows =
      channel === undefined
        ? (this.db
            .prepare('SELECT * FROM tasks ORDER BY created_at ASC, rowid ASC')
            .all() as Record<string, unknown>[])
        : (this.db
            .prepare(
              'SELECT * FROM tasks WHERE channel = ? ORDER BY created_at ASC, rowid ASC',
            )
            .all(channel) as Record<string, unknown>[])
    return rows.map((r) => mapTaskRow({ ...r }))
  }

  insertTask(task: BoardTask): void {
    this.db
      .prepare(
        `INSERT INTO tasks (
          id, channel, thread_id, title, status, assignee,
          lease_token, lease_expires_at, block_kind, block_reason,
          result, labels_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        task.id,
        task.channel,
        task.threadId,
        task.title,
        task.status,
        task.assignee,
        task.leaseToken,
        task.leaseExpiresAt,
        task.blockKind,
        task.blockReason,
        task.result,
        JSON.stringify(task.labels),
        task.createdAt,
        task.updatedAt,
      )
  }

  updateTask(task: BoardTask): void {
    this.db
      .prepare(
        `UPDATE tasks SET
          status = ?, assignee = ?, lease_token = ?, lease_expires_at = ?,
          block_kind = ?, block_reason = ?, result = ?, labels_json = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        task.status,
        task.assignee,
        task.leaseToken,
        task.leaseExpiresAt,
        task.blockKind,
        task.blockReason,
        task.result,
        JSON.stringify(task.labels),
        task.updatedAt,
        task.id,
      )
  }

  appendEvent(event: Omit<BoardEvent, 'seq'>): BoardEvent {
    const info = this.db
      .prepare(
        `INSERT INTO events (type, channel, thread_id, task_id, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        event.type,
        event.channel,
        event.threadId,
        event.taskId,
        JSON.stringify(event.payload),
        event.createdAt,
      )
    return {
      seq: Number(info.lastInsertRowid),
      ...event,
    }
  }

  listEvents(limit = 100): BoardEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM events ORDER BY seq DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[]
    return rows.reverse().map((r) => mapEventRow({ ...r }))
  }

  close(): void {
    this.db.close()
  }
}
