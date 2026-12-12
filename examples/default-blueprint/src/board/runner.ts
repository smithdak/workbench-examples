import { canComplete } from '../blueprint/router.js'
import type { TransitionEvent, WorkRequest, WorkState } from '../blueprint/types.js'
import type { BoardTask, Thread, WorkbenchBoard } from './types.js'

export interface BlueprintCycleResult {
  thread: Thread
  task: BoardTask
  finalState: WorkState
  completed: boolean
  rejectedEvents: Array<{ event: TransitionEvent; reason: string }>
}

export async function runBlueprintCycle(
  board: WorkbenchBoard,
  request: WorkRequest,
  events: TransitionEvent[],
  actor = 'builder',
): Promise<BlueprintCycleResult> {
  const labels: Record<string, string> = {
    'request.id': request.id,
    'request.kind': request.kind,
    'request.needs_spec': String(request.needsSpec),
    'request.has_open_scoping': String(request.hasOpenScoping),
  }
  if (request.existingPrNumber !== undefined) {
    labels['request.pr'] = String(request.existingPrNumber)
  }

  const { thread } = board.postThread({
    id: `inbox-${request.id}`,
    channel: 'inbox',
    title: request.title,
    body: `Automated cycle for request ${request.id}`,
    author: 'coordinator',
    labels,
  })

  await board.flushWatchers()

  const rejectedEvents: Array<{ event: TransitionEvent; reason: string }> = []
  let latestThread = board.getThread(thread.id) ?? thread
  let latestTask = board.getTask(`task-${thread.id}`)

  for (const event of events) {
    const out = board.applyWorkflowEvent(thread.id, event, actor)
    latestThread = out.thread
    latestTask = out.task
    if (!out.result.accepted) {
      rejectedEvents.push({ event, reason: out.result.reason })
    }
  }

  const finalState = board.getThreadState(thread.id)
  if (!finalState) {
    throw new Error(`Missing final workflow state on thread ${thread.id}`)
  }

  if (!latestTask) {
    throw new Error(`Missing linked task for thread ${thread.id}`)
  }

  return {
    thread: latestThread,
    task: latestTask,
    finalState,
    completed: canComplete(finalState) && latestTask.status === 'completed',
    rejectedEvents,
  }
}
