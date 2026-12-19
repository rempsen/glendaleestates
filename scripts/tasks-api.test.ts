// upgrade/tasks: follow_up_tasks client API (src/lib/tasks/tasksApi.ts) with a fake Supabase client, plus
// buyerVisibleOpenTaskTitles (src/lib/tasks/buyerVisible.ts).
import { test, expect, describe } from 'bun:test';
import {
  buildTaskInsert, canDeleteTask, cleanTaskPatch, createTask, deleteTask, diffTask, listQueryPlan, normalizeTitle,
  recreateTask, restoreStatus, transitionTask, updateTask, isTaskConflict, TaskValidationError, TaskPermissionError,
  TASK_CONFLICT_MESSAGE, type FollowUpTask,
} from '../src/lib/tasks/tasksApi';
import { buyerVisibleOpenTaskTitles } from '../src/lib/tasks/buyerVisible';

const task = (over: Partial<FollowUpTask> = {}): FollowUpTask => ({
  id: 't1', submission_id: 's24', quote_line_id: null, title: 'Call Mike about the stair nosing', details: null,
  assignee_user_id: 'u-brian', due_date: '2026-12-21', priority: 'normal', status: 'open', client_visible: false,
  created_by: 'u-noni', created_at: '2026-12-01T00:00:00Z', updated_at: 'v0', completed_at: null, legacy_id: null, ...over,
});

/** In-memory follow_up_tasks + audit log, honouring eq filters and the updated_at guard like PostgREST would. */
function fakeClient(rows: FollowUpTask[], opts: { deleteAllowed?: boolean; bumpBeforeUpdate?: boolean } = {}) {
  const audits: Array<Record<string, unknown>> = [];
  const writes: Array<{ op: string; values?: Record<string, unknown>; filters: Record<string, unknown> }> = [];
  let n = 0;
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'u-noni', email: 'noni@bmdmaterials.com' } } }) },
    from(table: string) {
      if (table === 'submission_audit_logs') return { insert: async (r: Record<string, unknown>) => { audits.push(r); return { error: null }; } };
      const filters: Record<string, unknown> = {};
      let op = 'select';
      let values: Record<string, unknown> | undefined;
      const matching = () => rows.filter((r) => Object.entries(filters).every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v));
      const q = {
        select: () => q,
        order: () => q,
        insert: (v: Record<string, unknown>) => { op = 'insert'; values = v; return q; },
        update: (v: Record<string, unknown>) => { op = 'update'; values = v; return q; },
        delete: () => { op = 'delete'; return q; },
        eq: (k: string, v: unknown) => { filters[k] = v; return q; },
        single: async () => {
          writes.push({ op, values, filters });
          const row = { ...task({ id: `new${++n}`, updated_at: `v${n}`, created_by: 'u-noni' }), ...values } as FollowUpTask;
          rows.push(row);
          return { data: row, error: null };
        },
        maybeSingle: async () => {
          if (opts.bumpBeforeUpdate) rows.forEach((r) => { r.updated_at = 'someone-else'; });
          const hit = matching()[0];
          writes.push({ op, values, filters });
          if (!hit) return { data: null, error: null };
          Object.assign(hit, values, { updated_at: `v${++n}` });
          return { data: { ...hit }, error: null };
        },
        then(resolve: (r: unknown) => void) {
          writes.push({ op, values, filters });
          if (op === 'delete') {
            if (!opts.deleteAllowed) return resolve({ data: [], error: null });
            const hit = matching();
            hit.forEach((h) => rows.splice(rows.indexOf(h), 1));
            return resolve({ data: hit.map((h) => ({ id: h.id })), error: null });
          }
          return resolve({ data: matching(), error: null });
        },
      };
      return q;
    },
  };
  return { client: client as never, audits, writes, rows };
}

describe('pure builders', () => {
  test('normalizeTitle trims, collapses whitespace and enforces 1–300 chars', () => {
    expect(normalizeTitle('  Call   Mike \n')).toBe('Call Mike');
    expect(() => normalizeTitle('   ')).toThrow(TaskValidationError);
    expect(normalizeTitle('x'.repeat(300))).toHaveLength(300);
    expect(() => normalizeTitle('x'.repeat(301))).toThrow(/300/);
  });

  test('cleanTaskPatch: editable keys only; status / creator / ids are rejected', () => {
    expect(cleanTaskPatch({ title: ' a ', details: '  ', due_date: null, priority: 'high', client_visible: 1, assignee_user_id: '' }))
      .toEqual({ title: 'a', details: null, due_date: null, priority: 'high', client_visible: false, assignee_user_id: null });
    for (const k of ['status', 'created_by', 'id', 'submission_id', 'updated_at', 'completed_at', 'legacy_id']) {
      expect(() => cleanTaskPatch({ [k]: 'x' })).toThrow(TaskValidationError);
    }
    expect(() => cleanTaskPatch({ priority: 'low' })).toThrow(/priority/);
    expect(() => cleanTaskPatch({ due_date: '21/12/2026' })).toThrow(/YYYY-MM-DD/);
  });

  test('buildTaskInsert: always status open, defaults normal / not client-visible', () => {
    expect(buildTaskInsert({ submission_id: 's1', title: ' Order grout ' })).toEqual({
      submission_id: 's1', status: 'open', title: 'Order grout', details: null, assignee_user_id: null, due_date: null,
      priority: 'normal', client_visible: false, quote_line_id: null,
    });
    expect(() => buildTaskInsert({ submission_id: '', title: 'x' })).toThrow();
  });

  test('diffTask lists only changed keys', () => {
    expect(diffTask(task(), { title: task().title, priority: 'urgent' }, ['title', 'priority'])).toEqual({ priority: { old: 'normal', new: 'urgent' } });
  });

  test('canDeleteTask: creator or admin', () => {
    expect(canDeleteTask(task(), { userId: 'u-noni', isAdmin: false })).toBe(true);
    expect(canDeleteTask(task(), { userId: 'u-brian', isAdmin: false })).toBe(false);
    expect(canDeleteTask(task({ created_by: null }), { userId: 'u-brian', isAdmin: true })).toBe(true);
    expect(canDeleteTask(task({ created_by: null }), { userId: null, isAdmin: false })).toBe(false);
  });

  test('listQueryPlan per tab', () => {
    expect(listQueryPlan({ scope: 'mine', userId: 'u1' })).toEqual({ eq: [['assignee_user_id', 'u1']], in: [['status', ['open', 'waiting_buyer', 'waiting_office']]], isNull: [], limit: 1000 });
    expect(listQueryPlan({ scope: 'open', assignee: 'unassigned', priority: 'urgent' })).toEqual({ eq: [['priority', 'urgent']], in: [['status', ['open', 'waiting_buyer', 'waiting_office']]], isNull: ['assignee_user_id'], limit: 1000 });
    expect(listQueryPlan({ scope: 'done' })).toEqual({ eq: [], in: [['status', ['done', 'cancelled']]], isNull: [], limit: 200 });
    expect(listQueryPlan({ scope: 'open', status: 'waiting_buyer', assignee: 'u2' }).eq).toEqual([['assignee_user_id', 'u2'], ['status', 'waiting_buyer']]);
    expect(() => listQueryPlan({ scope: 'mine' })).toThrow();
  });
});

describe('writes', () => {
  test('createTask inserts the built payload and audits task_update', async () => {
    const f = fakeClient([]);
    const t = await createTask(f.client, { submission_id: 's24', title: 'Confirm grout colour', due_date: '2026-12-21', priority: 'high' });
    expect(t.title).toBe('Confirm grout colour');
    expect(f.writes[0]).toMatchObject({ op: 'insert', values: { status: 'open', submission_id: 's24', priority: 'high' } });
    expect(f.audits).toHaveLength(1);
    expect(f.audits[0]).toMatchObject({ submission_id: 's24', action_type: 'task_update', changed_by_user_id: 'u-noni' });
  });

  test('updateTask is conditional on updated_at and audits only the diff', async () => {
    const f = fakeClient([task()]);
    const next = await updateTask(f.client, task(), { priority: 'urgent', title: task().title });
    expect(next.priority).toBe('urgent');
    expect(f.writes[0]).toMatchObject({ op: 'update', values: { priority: 'urgent' }, filters: { id: 't1', updated_at: 'v0' } });
    expect(f.audits[0].changes).toEqual({ task_id: 't1', priority: { old: 'normal', new: 'urgent' } });
  });

  test('a no-op edit writes nothing', async () => {
    const f = fakeClient([task()]);
    expect(await updateTask(f.client, task(), { title: task().title })).toEqual(task());
    expect(f.writes).toHaveLength(0);
    expect(f.audits).toHaveLength(0);
  });

  test('stale updated_at → TaskConflictError, no audit', async () => {
    const f = fakeClient([task()], { bumpBeforeUpdate: true });
    const err = await updateTask(f.client, task(), { priority: 'high' }).catch((e) => e);
    expect(isTaskConflict(err)).toBe(true);
    expect(err.message).toBe(TASK_CONFLICT_MESSAGE);
    expect(f.audits).toHaveLength(0);
  });

  test('transitionTask uses the machine: allowed events write the next status; others are refused without a write', async () => {
    const f = fakeClient([task({ status: 'waiting_buyer' })]);
    const done = await transitionTask(f.client, task({ status: 'waiting_buyer' }), 'COMPLETE');
    expect(done.status).toBe('done');
    expect(f.writes[0].values).toEqual({ status: 'done' });
    expect(f.audits[0].changes).toMatchObject({ status: { old: 'waiting_buyer', new: 'done' }, event: 'COMPLETE' });
    const before = f.writes.length;
    await expect(transitionTask(f.client, done, 'START_WAITING_BUYER')).rejects.toThrow(TaskValidationError);
    expect(f.writes.length).toBe(before);
  });

  test('restoreStatus (undo) goes back along a machine path in one write', async () => {
    const f = fakeClient([task({ status: 'done', updated_at: 'v5' })]);
    const back = await restoreStatus(f.client, task({ status: 'done', updated_at: 'v5' }), 'waiting_buyer');
    expect(back.status).toBe('waiting_buyer');
    expect(f.writes).toHaveLength(1);
    expect(f.audits[0].changes).toMatchObject({ events: ['REOPEN', 'START_WAITING_BUYER'] });
  });

  test('deleteTask: refused before any request when not creator/admin; RLS refusal (0 rows) is an error', async () => {
    const f = fakeClient([task()]);
    await expect(deleteTask(f.client, task(), { userId: 'u-brian', isAdmin: false })).rejects.toThrow(TaskPermissionError);
    expect(f.writes).toHaveLength(0);
    await expect(deleteTask(f.client, task(), { userId: 'u-noni', isAdmin: false })).rejects.toThrow(/not deleted/);
    const ok = fakeClient([task()], { deleteAllowed: true });
    await deleteTask(ok.client, task(), { userId: 'u-noni', isAdmin: false });
    expect(ok.rows).toHaveLength(0);
    expect(ok.audits[0]).toMatchObject({ action_type: 'task_update' });
  });

  test('recreateTask (undo delete) keeps id, status and legacy id', async () => {
    const f = fakeClient([]);
    await recreateTask(f.client, task({ status: 'waiting_office', legacy_id: 's24:fu-1' }));
    expect(f.writes[0].values).toMatchObject({ id: 't1', status: 'waiting_office', legacy_id: 's24:fu-1', title: task().title });
  });
});

describe('buyerVisibleOpenTaskTitles', () => {
  test('only client-visible, still-open tasks; titles only, trimmed, de-duplicated, oldest first', () => {
    const rows = [
      { title: 'Pick a grout colour', status: 'open', client_visible: true, created_at: '2' },
      { title: 'Internal: chase supplier', status: 'open', client_visible: false, created_at: '1' },
      { title: ' Confirm  stair nosing ', status: 'waiting_buyer', client_visible: true, created_at: '1' },
      { title: 'Old question', status: 'done', client_visible: true, created_at: '0' },
      { title: 'Dropped', status: 'cancelled', client_visible: true, created_at: '0' },
      { title: 'Pick a grout colour', status: 'waiting_office', client_visible: true, created_at: '3' },
      { title: '   ', status: 'open', client_visible: true, created_at: '4' },
    ];
    expect(buyerVisibleOpenTaskTitles(rows)).toEqual(['Confirm stair nosing', 'Pick a grout colour']);
    expect(buyerVisibleOpenTaskTitles([])).toEqual([]);
  });
});

describe('one writer', () => {
  test("only src/lib/tasks/tasksApi.ts touches follow_up_tasks from the browser; the console no longer edits JSON follow-ups", async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs');
    const { join, relative } = await import('node:path');
    const root = join(import.meta.dir, '..');
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => {
      const p = join(d, f);
      return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
    });
    const touching = walk(join(root, 'src'))
      .filter((p) => /from\(\s*['"]follow_up_tasks['"]/.test(readFileSync(p, 'utf8')))
      .map((p) => relative(root, p));
    expect(touching).toEqual(['src/lib/tasks/tasksApi.ts']);
    const notes = readFileSync(join(root, 'src/components/quote/NotesPanels.tsx'), 'utf8');
    expect(notes).not.toMatch(/addFollowUp|toggleFollowUpDone|removeFollowUp|followUps:/);
  });
});
