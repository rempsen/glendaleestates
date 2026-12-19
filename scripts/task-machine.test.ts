// upgrade/tasks: follow-up task lifecycle machine (src/lib/tasks/taskMachine.ts) and its derived helpers.
import { test, expect, describe } from 'bun:test';
import { createActor } from 'xstate';
import {
  allowedTaskEvents, nextTaskStatus, statusPath, taskMachine, TASK_EVENTS, EVENT_LABELS, isTaskStatus,
  type TaskEventType,
} from '../src/lib/tasks/taskMachine';
import { TASK_STATUSES, type TaskStatus } from '../supabase/functions/_shared/taskDates';

// The intended table, written out once so the machine is checked against it (not against itself).
const EXPECTED: Record<TaskStatus, Partial<Record<TaskEventType, TaskStatus>>> = {
  open: { COMPLETE: 'done', START_WAITING_BUYER: 'waiting_buyer', START_WAITING_OFFICE: 'waiting_office', CANCEL: 'cancelled' },
  waiting_buyer: { COMPLETE: 'done', START_WAITING_OFFICE: 'waiting_office', RESUME: 'open', CANCEL: 'cancelled' },
  waiting_office: { COMPLETE: 'done', START_WAITING_BUYER: 'waiting_buyer', RESUME: 'open', CANCEL: 'cancelled' },
  done: { REOPEN: 'open' },
  cancelled: { REOPEN: 'open' },
};

describe('task machine', () => {
  test('the machine has exactly the five database statuses, starting at open', () => {
    expect(Object.keys(taskMachine.root.states).sort()).toEqual([...TASK_STATUSES].sort());
    expect(createActor(taskMachine).start().getSnapshot().value).toBe('open');
  });

  test('allowedTaskEvents matches the table, in TASK_EVENTS order', () => {
    for (const s of TASK_STATUSES) {
      expect(allowedTaskEvents(s)).toEqual(TASK_EVENTS.filter((e) => e in EXPECTED[s]));
    }
  });

  test('nextTaskStatus: every (status, event) pair — allowed ones land on the table value, the rest are null', () => {
    for (const s of TASK_STATUSES) {
      for (const e of TASK_EVENTS) expect(nextTaskStatus(s, e)).toBe(EXPECTED[s][e] ?? null);
    }
  });

  test('derived helpers agree with a running actor', () => {
    const actor = createActor(taskMachine).start();
    const walk: TaskEventType[] = ['START_WAITING_BUYER', 'START_WAITING_OFFICE', 'RESUME', 'COMPLETE', 'REOPEN', 'CANCEL', 'REOPEN'];
    let status: TaskStatus = 'open';
    for (const e of walk) {
      const predicted = nextTaskStatus(status, e);
      actor.send({ type: e });
      expect(actor.getSnapshot().value).toBe(predicted!);
      status = predicted!;
    }
  });

  test('unknown statuses and events are refused', () => {
    expect(allowedTaskEvents('archived')).toEqual([]);
    expect(nextTaskStatus('archived', 'COMPLETE')).toBeNull();
    expect(nextTaskStatus('open', 'EXPLODE' as TaskEventType)).toBeNull();
    expect(isTaskStatus('open')).toBe(true);
    expect(isTaskStatus('')).toBe(false);
  });

  test('done and cancelled are not final: they can be reopened', () => {
    expect(nextTaskStatus('done', 'REOPEN')).toBe('open');
    expect(nextTaskStatus('cancelled', 'REOPEN')).toBe('open');
    expect(nextTaskStatus('done', 'CANCEL')).toBeNull();
  });

  test('statusPath: shortest event path (undo of complete / cancel back to a waiting state)', () => {
    expect(statusPath('open', 'open')).toEqual([]);
    expect(statusPath('done', 'open')).toEqual(['REOPEN']);
    expect(statusPath('done', 'waiting_buyer')).toEqual(['REOPEN', 'START_WAITING_BUYER']);
    expect(statusPath('cancelled', 'waiting_office')).toEqual(['REOPEN', 'START_WAITING_OFFICE']);
    expect(statusPath('open', 'nope')).toBeNull();
  });

  test('every event has a button label', () => {
    for (const e of TASK_EVENTS) expect(EVENT_LABELS[e]).toBeTruthy();
  });
});
