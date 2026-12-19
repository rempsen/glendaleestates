// Follow-up task lifecycle (XState v5). The machine is the ONE definition of which status changes are allowed; the UI
// (inline status actions), the API (transitionTask) and the tests all ask it through `allowedTaskEvents` /
// `nextTaskStatus`, which resolve a snapshot at the stored status and ask the machine (`snapshot.can`,
// `transition(machine, snapshot, event)`) instead of keeping a second transition table.
//
//   open ──START_WAITING_BUYER──▶ waiting_buyer ──RESUME──▶ open
//   open ──START_WAITING_OFFICE─▶ waiting_office ─RESUME──▶ open
//   waiting_buyer ⇄ waiting_office (START_WAITING_*)
//   open / waiting_* ──COMPLETE──▶ done        open / waiting_* ──CANCEL──▶ cancelled
//   done / cancelled ──REOPEN──▶ open
//
// Done and cancelled are not XState `final` states: a task can be reopened.
import { setup, transition } from 'xstate';
import { TASK_STATUSES, type TaskStatus } from '@shared/taskDates';

export {
  isOverdue, isDueToday, taskBucket, groupTasks, compareTasks, dueChipDate, chipForDate, winnipegToday, addDays,
  daysBetween, formatDueDate, relativeDue, isActiveStatus, DUE_CHIPS, BUCKET_ORDER, BUCKET_LABELS, STATUS_LABELS,
  PRIORITY_LABELS, TASK_STATUSES, TASK_PRIORITIES, WINNIPEG_OFFSET_MINUTES,
} from '@shared/taskDates';
export type { TaskStatus, TaskPriority, TaskBucket, DueChip, DatedTask } from '@shared/taskDates';

export type TaskEventType = 'START_WAITING_BUYER' | 'START_WAITING_OFFICE' | 'RESUME' | 'COMPLETE' | 'CANCEL' | 'REOPEN';
export type TaskEvent = { type: TaskEventType };

/** Every event, in the order the UI offers them. */
export const TASK_EVENTS: readonly TaskEventType[] = [
  'COMPLETE', 'START_WAITING_BUYER', 'START_WAITING_OFFICE', 'RESUME', 'REOPEN', 'CANCEL',
];

/** Button wording for each event (the UI's inline actions). */
export const EVENT_LABELS: Record<TaskEventType, string> = {
  COMPLETE: 'Mark done',
  START_WAITING_BUYER: 'Waiting on buyer',
  START_WAITING_OFFICE: 'Waiting on office',
  RESUME: 'Resume',
  REOPEN: 'Reopen',
  CANCEL: 'Cancel task',
};

export const taskMachine = setup({
  types: { events: {} as TaskEvent },
}).createMachine({
  id: 'followUpTask',
  initial: 'open',
  states: {
    open: {
      on: {
        START_WAITING_BUYER: 'waiting_buyer',
        START_WAITING_OFFICE: 'waiting_office',
        COMPLETE: 'done',
        CANCEL: 'cancelled',
      },
    },
    waiting_buyer: {
      on: {
        RESUME: 'open',
        START_WAITING_OFFICE: 'waiting_office',
        COMPLETE: 'done',
        CANCEL: 'cancelled',
      },
    },
    waiting_office: {
      on: {
        RESUME: 'open',
        START_WAITING_BUYER: 'waiting_buyer',
        COMPLETE: 'done',
        CANCEL: 'cancelled',
      },
    },
    done: { on: { REOPEN: 'open' } },
    cancelled: { on: { REOPEN: 'open' } },
  },
});

export const isTaskStatus = (s: unknown): s is TaskStatus => typeof s === 'string' && (TASK_STATUSES as readonly string[]).includes(s);

/** A snapshot of the machine sitting in `status` (a stored row's status). */
function snapshotAt(status: TaskStatus) {
  return taskMachine.resolveState({ value: status, context: {} });
}

/** Events the machine accepts from `status`, in TASK_EVENTS order. Unknown statuses accept nothing. */
export function allowedTaskEvents(status: string): TaskEventType[] {
  if (!isTaskStatus(status)) return [];
  const snap = snapshotAt(status);
  return TASK_EVENTS.filter((type) => snap.can({ type }));
}

/** The status after `event`, or null when the machine does not allow it from `status`. */
export function nextTaskStatus(status: string, event: TaskEventType): TaskStatus | null {
  if (!isTaskStatus(status) || !TASK_EVENTS.includes(event)) return null;
  const snap = snapshotAt(status);
  if (!snap.can({ type: event })) return null;
  const [next] = transition(taskMachine, snap, { type: event });
  const value = next.value;
  return isTaskStatus(value) ? value : null;
}

/** Shortest list of events taking a task from `from` to `to` (empty when equal), or null when unreachable. */
export function statusPath(from: string, to: string): TaskEventType[] | null {
  if (!isTaskStatus(from) || !isTaskStatus(to)) return null;
  if (from === to) return [];
  const seen = new Set<TaskStatus>([from]);
  let frontier: Array<{ at: TaskStatus; path: TaskEventType[] }> = [{ at: from, path: [] }];
  while (frontier.length) {
    const next: typeof frontier = [];
    for (const { at, path } of frontier) {
      for (const e of allowedTaskEvents(at)) {
        const s = nextTaskStatus(at, e);
        if (!s || seen.has(s)) continue;
        if (s === to) return [...path, e];
        seen.add(s);
        next.push({ at: s, path: [...path, e] });
      }
    }
    frontier = next;
  }
  return null;
}
