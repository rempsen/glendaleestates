// =====================================================================
// Follow-up task dates and buckets — pure, ZERO IMPORTS (used by src/lib/tasks/*, the task-digest edge function and
// bun tests).
//
// Time zone: the office is in Winnipeg. Manitoba stays on UTC-5 all year from 2026 (no more CST/CDT switch), so
// "today" is computed with a FIXED -05:00 offset, the same way the sister project does it, instead of the IANA
// America/Winnipeg rules shipped in whatever runtime happens to run this (Deno, browsers and bun may carry tz data
// that still has the old switch). If the province ever changes again, change WINNIPEG_OFFSET_MINUTES here only.
// Due dates are calendar dates (`YYYY-MM-DD`, Postgres `date`); all arithmetic below is on UTC midnights of those
// dates so no local clock can shift them.
// =====================================================================

export const WINNIPEG_OFFSET_MINUTES = -5 * 60;

export type TaskStatus = 'open' | 'waiting_buyer' | 'waiting_office' | 'done' | 'cancelled';
export type TaskPriority = 'normal' | 'high' | 'urgent';

export const TASK_STATUSES: readonly TaskStatus[] = ['open', 'waiting_buyer', 'waiting_office', 'done', 'cancelled'];
export const TASK_PRIORITIES: readonly TaskPriority[] = ['normal', 'high', 'urgent'];

export const STATUS_LABELS: Record<TaskStatus, string> = {
  open: 'Open',
  waiting_buyer: 'Waiting on buyer',
  waiting_office: 'Waiting on office',
  done: 'Done',
  cancelled: 'Cancelled',
};
export const PRIORITY_LABELS: Record<TaskPriority, string> = { normal: 'Normal', high: 'High', urgent: 'Urgent' };

/** A task still needs someone (anything but done / cancelled). */
export const isActiveStatus = (s: string): boolean => s !== 'done' && s !== 'cancelled';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` → UTC midnight ms, or null when not a real calendar date. */
export function parseDateOnly(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = DATE_RE.exec(s.slice(0, 10));
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(ms);
  if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return null;
  return ms;
}

const pad = (n: number) => String(n).padStart(2, '0');
const fromMs = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

/** Today's calendar date in Winnipeg (fixed UTC-5), as `YYYY-MM-DD`. */
export function winnipegToday(now: Date): string {
  return fromMs(now.getTime() + WINNIPEG_OFFSET_MINUTES * 60_000);
}

/** `date` plus `days` calendar days. Throws on an invalid date (callers pass winnipegToday or a stored due_date). */
export function addDays(date: string, days: number): string {
  const ms = parseDateOnly(date);
  if (ms === null) throw new Error(`Invalid date: ${date}`);
  return fromMs(ms + days * DAY_MS);
}

/** Whole days from `from` to `to` (negative when `to` is earlier); null if either is not a date. */
export function daysBetween(from: string, to: string): number | null {
  const a = parseDateOnly(from);
  const b = parseDateOnly(to);
  if (a === null || b === null) return null;
  return Math.round((b - a) / DAY_MS);
}

/** 0 = Sunday … 6 = Saturday. */
export const weekday = (date: string): number => new Date(parseDateOnly(date) ?? NaN).getUTCDay();

export type DueChip = 'today' | 'tomorrow' | 'next_week';
export const DUE_CHIPS: ReadonlyArray<{ chip: DueChip; label: string }> = [
  { chip: 'today', label: 'Today' },
  { chip: 'tomorrow', label: 'Tomorrow' },
  { chip: 'next_week', label: 'Next week' },
];

/** The date a quick-pick chip means, from Winnipeg's today. "Next week" is the next Monday (a week on, on a Monday). */
export function dueChipDate(chip: DueChip, today: string): string {
  if (chip === 'today') return today;
  if (chip === 'tomorrow') return addDays(today, 1);
  const wd = weekday(today);
  return addDays(today, wd === 1 ? 7 : (8 - wd) % 7 || 7);
}

/** Which chip (if any) a stored due date matches today, so the quick-add row can show it selected. */
export function chipForDate(date: string | null, today: string): DueChip | null {
  if (!date) return null;
  for (const { chip } of DUE_CHIPS) if (dueChipDate(chip, today) === date) return chip;
  return null;
}

export interface DatedTask { status: string; due_date: string | null }

/** Open (not done / cancelled) and due before today. A task due today is not overdue. */
export function isOverdue(task: DatedTask, today: string): boolean {
  if (!isActiveStatus(task.status)) return false;
  const d = daysBetween(today, task.due_date ?? '');
  return d !== null && d < 0;
}

export const isDueToday = (task: DatedTask, today: string): boolean =>
  isActiveStatus(task.status) && !!task.due_date && task.due_date.slice(0, 10) === today;

export type TaskBucket = 'overdue' | 'today' | 'upcoming' | 'no_date' | 'done';
export const BUCKET_ORDER: readonly TaskBucket[] = ['overdue', 'today', 'upcoming', 'no_date', 'done'];
export const BUCKET_LABELS: Record<TaskBucket, string> = {
  overdue: 'Overdue', today: 'Today', upcoming: 'Upcoming', no_date: 'No date', done: 'Done',
};

/** Done and cancelled share the collapsed "Done" group. */
export function taskBucket(task: DatedTask, today: string): TaskBucket {
  if (!isActiveStatus(task.status)) return 'done';
  const d = daysBetween(today, task.due_date ?? '');
  if (d === null) return 'no_date';
  if (d < 0) return 'overdue';
  if (d === 0) return 'today';
  return 'upcoming';
}

const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, normal: 2 };

/** Display order inside a bucket: earliest due first, then priority (urgent first), then oldest created. */
export function compareTasks(
  a: DatedTask & { priority?: string; created_at?: string },
  b: DatedTask & { priority?: string; created_at?: string },
): number {
  const da = parseDateOnly(a.due_date) ?? Number.POSITIVE_INFINITY;
  const db = parseDateOnly(b.due_date) ?? Number.POSITIVE_INFINITY;
  if (da !== db) return da < db ? -1 : 1;
  const pa = PRIORITY_RANK[a.priority ?? 'normal'] ?? 2;
  const pb = PRIORITY_RANK[b.priority ?? 'normal'] ?? 2;
  if (pa !== pb) return pa - pb;
  return (a.created_at ?? '').localeCompare(b.created_at ?? '');
}

/** Tasks grouped into the five buckets, each sorted; Done sorts newest first. Empty buckets are kept (callers hide them). */
export function groupTasks<T extends DatedTask & { priority?: string; created_at?: string; completed_at?: string | null; updated_at?: string }>(
  tasks: readonly T[], today: string,
): Record<TaskBucket, T[]> {
  const out: Record<TaskBucket, T[]> = { overdue: [], today: [], upcoming: [], no_date: [], done: [] };
  for (const t of tasks) out[taskBucket(t, today)].push(t);
  for (const b of BUCKET_ORDER) if (b !== 'done') out[b].sort(compareTasks);
  out.done.sort((a, b) => (b.completed_at ?? b.updated_at ?? '').localeCompare(a.completed_at ?? a.updated_at ?? ''));
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Mon, Dec 21" (adds the year when it is not `today`'s year). */
export function formatDueDate(date: string, today?: string): string {
  const ms = parseDateOnly(date);
  if (ms === null) return '';
  const d = new Date(ms);
  const sameYear = !today || today.slice(0, 4) === date.slice(0, 4);
  return `${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}${sameYear ? '' : `, ${d.getUTCFullYear()}`}`;
}

/** "Today", "Tomorrow", "Yesterday", "In 3 days", "3 days ago". */
export function relativeDue(date: string, today: string): string {
  const d = daysBetween(today, date);
  if (d === null) return '';
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  return d > 0 ? `In ${d} days` : `${-d} days ago`;
}
