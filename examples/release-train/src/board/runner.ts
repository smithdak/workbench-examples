import { canCompleteRelease } from '../blueprint/router.js'
import type {
  ReleaseEvent,
  ReleaseRequest,
  ReleaseState,
} from '../blueprint/types.js'
import type { BoardTask, ReleaseBoard, Thread } from './types.js'

export interface ReleaseCycleResult {
  thread: Thread
  task: BoardTask
  finalState: ReleaseState
  completed: boolean
  rejectedEvents: Array<{ event: ReleaseEvent; reason: string }>
}

export async function runReleaseCycle(
  board: ReleaseBoard,
  request: ReleaseRequest,
  events: ReleaseEvent[],
  actor = 'deployer',
): Promise<ReleaseCycleResult> {
  const { thread } = board.postThread({
    id: `rel-${request.id}`,
    channel: 'releases',
    title: `Release ${request.version} (${request.kind})`,
    body: `version=${request.version}, kind=${request.kind}, duringFreeze=${request.duringFreeze}`,
    author: 'release-manager',
    labels: {
      'release.id': request.id,
      'release.version': request.version,
      'release.kind': request.kind,
      'release.during_freeze': String(request.duringFreeze),
    },
  })

  await board.flushWatchers()

  const rejectedEvents: Array<{ event: ReleaseEvent; reason: string }> = []
  let latestThread = board.getThread(thread.id) ?? thread
  let latestTask = board.getTask(`task-${thread.id}`)

  for (const event of events) {
    const out = board.applyReleaseEvent(thread.id, event, actor)
    latestThread = out.thread
    latestTask = out.task
    if (!out.result.accepted) {
      rejectedEvents.push({ event, reason: out.result.reason })
    }
  }

  const finalState = board.getReleaseState(thread.id)
  if (!finalState || !latestTask) {
    throw new Error(`Missing release state or task for ${thread.id}`)
  }

  return {
    thread: latestThread,
    task: latestTask,
    finalState,
    completed: canCompleteRelease(finalState) && latestTask.status === 'completed',
    rejectedEvents,
  }
}
