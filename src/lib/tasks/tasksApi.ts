// follow_up_tasks client API (migration 0018). The ONE writer of follow_up_tasks from the browser; every write is
// audited in submission_audit_logs with action_type 'task_update' (same shape as src/lib/followUps.ts).
//
// - Concurrency: updates are conditional on the row's `updated_at` (trigger-maintained). Zero rows matched ⇒ someone
//   else saved first ⇒ TaskConflictError (the hook reloads).
// - Status changes go only through the XState machine (transitionTask → nextTaskStatus); `updateTask` refuses a
//   `status` key. Undo of a status change (`restoreStatus`) is allowed only along a machine path.
// - Delete: the creator or an admin (RLS enforces the same rule; zero rows deleted ⇒ TaskPermissionError).
// The Supabase client is injected (structural type) so scripts/tasks-api.test.ts runs without a network.
import { nextTaskStatus, statusPath, type TaskEventType } from './taskMachine';
import { TASK_PRIORITIES, TASK_STATUSES, type TaskPriority, type TaskStatus } from '@shared/taskDates';

export const TASK_TITLE_MAX = 300;
export const TASK_CONFLICT_MESSAGE = 'Reloaded — someone else changed this task';

export interface FollowUpTask {
  id: string;
  submission_id: string;
  quote_line_id: string | null;
  title: string;
  details: string | null;
  assignee_user_id: string | null;
  due_date: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  client_visible: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  legacy_id: string | null;
}

/** A task row with its home (for My tasks / All open). */
export interface TaskWithHome extends FollowUpTask {
  submission: { unit_number: string | null; first_name: string | null; last_name: string | null } | null;
}

export class TaskConflictError extends Error { constructor() { super(TASK_CONFLICT_MESSAGE); this.name = 'TaskConflictError'; } }
export class TaskValidationError extends Error { constructor(m: string) { super(m); this.name = 'TaskValidationError'; } }
export class TaskPermissionError extends Error { constructor(m: string) { super(m); this.name = 'TaskPermissionError'; } }

export const isTaskConflict = (e: unknown): e is TaskConflictError => e instanceof Error && e.name === 'TaskConflictError';

// ---- Pure builders (tested) ----

/** Fields staff may edit directly. Status is excluded (machine only); ids, creator and timestamps are server-owned. */
export const EDITABLE_TASK_KEYS = ['title', 'details', 'assignee_user_id', 'due_date', 'priority', 'client_visible', 'quote_line_id'] as const;
export type EditableTaskKey = typeof EDITABLE_TASK_KEYS[number];
export type TaskPatch = Partial<Pick<FollowUpTask, EditableTaskKey>>;

export interface NewTaskInput {
  submission_id: string;
  title: string;
  details?: string | null;
  assignee_user_id?: string | null;
  due_date?: string | null;
  priority?: TaskPriority;
  client_visible?: boolean;
  quote_line_id?: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Trimmed title (whitespace collapsed); throws TaskValidationError when empty or over 300 characters. */
export function normalizeTitle(raw: string): string {
  const t = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!t) throw new TaskValidationError('A task needs a title');
  if (t.length > TASK_TITLE_MAX) throw new TaskValidationError(`Keep the title under ${TASK_TITLE_MAX} characters`);
  return t;
}

/** Validates and normalises an edit. Unknown keys (status, created_by, id, …) are rejected, not silently dropped. */
export function cleanTaskPatch(patch: Record<string, unknown>): TaskPatch {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (!(EDITABLE_TASK_KEYS as readonly string[]).includes(k)) throw new TaskValidationError(`Cannot change ${k} here`);
    switch (k as EditableTaskKey) {
      case 'title': out.title = normalizeTitle(String(v)); break;
      case 'details': { const d = v === null ? '' : String(v).trim(); out.details = d || null; break; }
      case 'due_date':
        if (v !== null && (typeof v !== 'string' || !DATE_RE.test(v))) throw new TaskValidationError('Due date must be YYYY-MM-DD');
        out.due_date = v; break;
      case 'priority':
        if (!(TASK_PRIORITIES as readonly unknown[]).includes(v)) throw new TaskValidationError(`Unknown priority ${String(v)}`);
        out.priority = v; break;
      case 'client_visible': out.client_visible = v === true; break;
      case 'assignee_user_id':
      case 'quote_line_id':
        out[k] = v === null || v === '' ? null : String(v); break;
    }
  }
  return out as TaskPatch;
}

/** The insert payload for a new task (no id / creator / timestamps: the database fills them). */
export function buildTaskInsert(input: NewTaskInput): Record<string, unknown> {
  if (!input.submission_id) throw new TaskValidationError('A task belongs to a home');
  const patch = cleanTaskPatch({
    title: input.title,
    details: input.details ?? null,
    assignee_user_id: input.assignee_user_id ?? null,
    due_date: input.due_date ?? null,
    priority: input.priority ?? 'normal',
    client_visible: input.client_visible ?? false,
    quote_line_id: input.quote_line_id ?? null,
  });
  return { submission_id: input.submission_id, status: 'open', ...patch };
}

/** `{ field: { old, new } }` for the audit row; only keys whose value changed. */
export function diffTask(before: Partial<FollowUpTask>, after: Partial<FollowUpTask>, keys: readonly string[]): Record<string, { old: unknown; new: unknown }> {
  const out: Record<string, { old: unknown; new: unknown }> = {};
  for (const k of keys) {
    const a = (before as Record<string, unknown>)[k] ?? null;
    const b = (after as Record<string, unknown>)[k] ?? null;
    if (a !== b) out[k] = { old: a, new: b };
  }
  return out;
}

export interface Me { userId: string | null; isAdmin: boolean }
export const canDeleteTask = (task: Pick<FollowUpTask, 'created_by'>, me: Me): boolean =>
  me.isAdmin || (!!me.userId && task.created_by === me.userId);

export type TaskScope = 'mine' | 'open' | 'done';
export interface TaskListFilters {
  scope: TaskScope;
  /** Required for scope 'mine'. */
  userId?: string | null;
  /** All open / Done: one assignee, or 'unassigned'. */
  assignee?: string | 'unassigned' | null;
  priority?: TaskPriority | null;
  status?: TaskStatus | null;
}

export const TASK_HOME_SELECT = '*, submission:buyer_selections(unit_number,first_name,last_name)';
const ACTIVE: TaskStatus[] = ['open', 'waiting_buyer', 'waiting_office'];

/** The REST filters for a list (pure, so the test pins exactly what each tab asks for). */
export function listQueryPlan(f: TaskListFilters): { eq: Array<[string, string]>; in: Array<[string, string[]]>; isNull: string[]; limit: number } {
  const eq: Array<[string, string]> = [];
  const inF: Array<[string, string[]]> = [];
  const isNull: string[] = [];
  if (f.scope === 'mine') {
    if (!f.userId) throw new TaskValidationError('My tasks needs the signed-in user');
    eq.push(['assignee_user_id', f.userId]);
  } else if (f.assignee === 'unassigned') isNull.push('assignee_user_id');
  else if (f.assignee) eq.push(['assignee_user_id', f.assignee]);
  if (f.status) {
    if (!(TASK_STATUSES as readonly string[]).includes(f.status)) throw new TaskValidationError(`Unknown status ${f.status}`);
    eq.push(['status', f.status]);
  } else inF.push(['status', f.scope === 'done' ? ['done', 'cancelled'] : ACTIVE]);
  if (f.priority) eq.push(['priority', f.priority]);
  return { eq, in: inF, isNull, limit: f.scope === 'done' ? 200 : 1000 };
}

// ---- I/O ----

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type TasksClient = { from: (table: string) => any; auth: { getUser: () => Promise<{ data: { user: { id: string; email?: string | null } | null } }> } };

const errMsg = (e: { message?: string } | null | undefined) => e?.message ?? String(e);

async function audit(client: TasksClient, submissionId: string, summary: string, changes: Record<string, unknown>): Promise<void> {
  try {
    const { data: { user } } = await client.auth.getUser();
    const r = await client.from('submission_audit_logs').insert({
      submission_id: submissionId,
      changed_by_user_id: user?.id ?? null,
      changed_by_email: user?.email ?? null,
      action_type: 'task_update',
      changes,
      change_summary: summary,
    });
    if (r?.error) console.error('task audit log failed', r.error);
  } catch (e) {
    console.error('task audit log failed', e);
  }
}

const clip = (s: string, n = 80) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export async function listTasksForSubmission(client: TasksClient, submissionId: string): Promise<FollowUpTask[]> {
  const r = await client.from('follow_up_tasks').select('*').eq('submission_id', submissionId).order('created_at', { ascending: true });
  if (r.error) throw new Error(errMsg(r.error));
  return (r.data ?? []) as FollowUpTask[];
}

export async function listTasks(client: TasksClient, filters: TaskListFilters): Promise<TaskWithHome[]> {
  const plan = listQueryPlan(filters);
  let q = client.from('follow_up_tasks').select(TASK_HOME_SELECT);
  for (const [k, v] of plan.eq) q = q.eq(k, v);
  for (const [k, v] of plan.in) q = q.in(k, v);
  for (const k of plan.isNull) q = q.is(k, null);
  q = filters.scope === 'done'
    ? q.order('completed_at', { ascending: false, nullsFirst: false }).order('updated_at', { ascending: false })
    : q.order('due_date', { ascending: true, nullsFirst: false }).order('created_at', { ascending: true });
  const r = await q.limit(plan.limit);
  if (r.error) throw new Error(errMsg(r.error));
  return (r.data ?? []) as TaskWithHome[];
}

/** Open tasks assigned to `userId` (nav badge). */
export async function countMyOpenTasks(client: TasksClient, userId: string): Promise<number> {
  const r = await client.from('follow_up_tasks').select('id', { count: 'exact', head: true })
    .eq('assignee_user_id', userId).in('status', ACTIVE);
  if (r.error) throw new Error(errMsg(r.error));
  return r.count ?? 0;
}

export async function createTask(client: TasksClient, input: NewTaskInput): Promise<FollowUpTask> {
  const values = buildTaskInsert(input);
  const r = await client.from('follow_up_tasks').insert(values).select('*').single();
  if (r.error) throw new Error(errMsg(r.error));
  const task = r.data as FollowUpTask;
  await audit(client, task.submission_id, `Task added: ${clip(task.title)}`, { task_id: task.id, created: values });
  return task;
}

async function conditionalUpdate(client: TasksClient, task: FollowUpTask, values: Record<string, unknown>): Promise<FollowUpTask> {
  const r = await client.from('follow_up_tasks').update(values)
    .eq('id', task.id).eq('updated_at', task.updated_at)
    .select('*').maybeSingle();
  if (r.error) throw new Error(errMsg(r.error));
  if (!r.data) throw new TaskConflictError();
  return r.data as FollowUpTask;
}

/** Edits fields (not status). No-op edits return the task unchanged without a write. */
export async function updateTask(client: TasksClient, task: FollowUpTask, patch: TaskPatch): Promise<FollowUpTask> {
  const clean = cleanTaskPatch(patch as Record<string, unknown>);
  const changes = diffTask(task, clean as Partial<FollowUpTask>, Object.keys(clean));
  if (!Object.keys(changes).length) return task;
  const next = await conditionalUpdate(client, task, Object.fromEntries(Object.keys(changes).map((k) => [k, (clean as Record<string, unknown>)[k]])));
  await audit(client, task.submission_id, `Task edited: ${clip(next.title)}`, { task_id: task.id, ...changes });
  return next;
}

/** Status change through the machine; refuses an event the machine does not allow from the stored status. */
export async function transitionTask(client: TasksClient, task: FollowUpTask, event: TaskEventType): Promise<FollowUpTask> {
  const to = nextTaskStatus(task.status, event);
  if (!to) throw new TaskValidationError(`Cannot ${event.toLowerCase().replace(/_/g, ' ')} a task that is ${task.status}`);
  const next = await conditionalUpdate(client, task, { status: to });
  await audit(client, task.submission_id, `Task ${to.replace('_', ' ')}: ${clip(next.title)}`, { task_id: task.id, status: { old: task.status, new: to }, event });
  return next;
}

/** Undo of a status change: back to `target`, only when the machine has a path there (e.g. done → REOPEN → waiting_buyer). */
export async function restoreStatus(client: TasksClient, task: FollowUpTask, target: TaskStatus): Promise<FollowUpTask> {
  if (task.status === target) return task;
  const path = statusPath(task.status, target);
  if (!path) throw new TaskValidationError(`Cannot go back from ${task.status} to ${target}`);
  const next = await conditionalUpdate(client, task, { status: target });
  await audit(client, task.submission_id, `Task restored: ${clip(next.title)}`, { task_id: task.id, status: { old: task.status, new: target }, events: path });
  return next;
}

export async function deleteTask(client: TasksClient, task: FollowUpTask, me: Me): Promise<void> {
  if (!canDeleteTask(task, me)) throw new TaskPermissionError('Only the person who created a task, or an admin, can delete it');
  const r = await client.from('follow_up_tasks').delete().eq('id', task.id).select('id');
  if (r.error) throw new Error(errMsg(r.error));
  if (!r.data?.length) throw new TaskPermissionError('Task not deleted — it may already be gone, or you cannot delete it');
  await audit(client, task.submission_id, `Task deleted: ${clip(task.title)}`, { task_id: task.id, deleted: { title: task.title, status: task.status } });
}

/** Undo of a delete: re-inserts the row with its id and fields (the undoer becomes its creator). */
export async function recreateTask(client: TasksClient, task: FollowUpTask): Promise<FollowUpTask> {
  const values = {
    ...buildTaskInsert(task),
    id: task.id,
    status: task.status,
    ...(task.legacy_id ? { legacy_id: task.legacy_id } : {}),
  };
  const r = await client.from('follow_up_tasks').insert(values).select('*').single();
  if (r.error) throw new Error(errMsg(r.error));
  const next = r.data as FollowUpTask;
  await audit(client, next.submission_id, `Task restored: ${clip(next.title)}`, { task_id: next.id, recreated: true });
  return next;
}
