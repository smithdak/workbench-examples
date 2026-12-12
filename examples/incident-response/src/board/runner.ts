import { canCloseIncident } from '../blueprint/router.js'
import type {
  IncidentAlert,
  IncidentEvent,
  IncidentState,
} from '../blueprint/types.js'
import type { BoardTask, IncidentBoard, Thread } from './types.js'

export interface IncidentCycleResult {
  thread: Thread
  task: BoardTask
  finalState: IncidentState
  closed: boolean
  rejectedEvents: Array<{ event: IncidentEvent; reason: string }>
}

export async function runIncidentCycle(
  board: IncidentBoard,
  alert: IncidentAlert,
  events: IncidentEvent[],
  actor = 'responder',
): Promise<IncidentCycleResult> {
  const { thread } = board.postThread({
    id: `alert-${alert.id}`,
    channel: 'alerts',
    title: alert.title,
    body: `severity=${alert.severity}, customerImpact=${alert.customerImpact}`,
    author: 'monitor',
    labels: {
      'alert.id': alert.id,
      'alert.severity': alert.severity,
      'alert.customer_impact': String(alert.customerImpact),
    },
  })

  await board.flushWatchers()

  const rejectedEvents: Array<{ event: IncidentEvent; reason: string }> = []
  let latestThread = board.getThread(thread.id) ?? thread
  let latestTask = board.getTask(`task-${thread.id}`)

  for (const event of events) {
    const out = board.applyIncidentEvent(thread.id, event, actor)
    latestThread = out.thread
    latestTask = out.task
    if (!out.result.accepted) {
      rejectedEvents.push({ event, reason: out.result.reason })
    }
  }

  const finalState = board.getIncidentState(thread.id)
  if (!finalState || !latestTask) {
    throw new Error(`Missing incident state or task for ${thread.id}`)
  }

  return {
    thread: latestThread,
    task: latestTask,
    finalState,
    closed: canCloseIncident(finalState) && latestTask.status === 'completed',
    rejectedEvents,
  }
}
