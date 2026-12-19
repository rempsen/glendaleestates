// Daily follow-up task digest — pure selection and builders (tested in scripts/task-digest.test.ts).
// Staff-only channels (assignee email, digest recipients, the Teams webhook). Inputs carry the buyer's unit and name,
// never contact details or task details. Every free-text value that lands in the Adaptive Card goes through
// `cardText` (no markdown, no URLs): buyer names and task titles can both contain text the buyer wrote.
import { ADAPTIVE_CARD_SCHEMA, cardText } from '../_shared/adaptiveCard.ts';
import {
  formatDueDate, isActiveStatus, isDueToday, isOverdue, PRIORITY_LABELS, relativeDue, STATUS_LABELS,
  type TaskPriority, type TaskStatus,
} from '../_shared/taskDates.ts';

export interface DigestTaskRow {
  id: string;
  submission_id: string;
  title: string;
  due_date: string | null;
  priority: string;
  status: string;
  assignee_user_id: string | null;
  unit_number: string | null;
  buyer_first_name: string | null;
  buyer_last_name: string | null;
  assignee_email: string | null;
  assignee_first_name: string | null;
  assignee_last_name: string | null;
}

export interface DigestPerson {
  assigneeId: string | null;
  assigneeName: string;
  assigneeEmail: string | null;
  overdue: DigestTaskRow[];
  dueToday: DigestTaskRow[];
}

type Json = Record<string, unknown>;

const name = (first: string | null | undefined, last: string | null | undefined) =>
  [first, last].map((s) => (s ?? '').trim()).filter(Boolean).join(' ');

/** PostgREST rows (with `buyer` and `assignee` embeds) → flat digest rows; rows without an id are dropped. */
export function digestRowsFromRest(rows: ReadonlyArray<Record<string, unknown>>): DigestTaskRow[] {
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const one = (v: unknown): Record<string, unknown> => (Array.isArray(v) ? (v[0] ?? {}) : (v && typeof v === 'object' ? v as Record<string, unknown> : {}));
  return rows.filter((r) => str(r.id) && str(r.submission_id)).map((r) => {
    const b = one(r.buyer);
    const a = one(r.assignee);
    return {
      id: String(r.id), submission_id: String(r.submission_id), title: String(r.title ?? ''),
      due_date: str(r.due_date), priority: String(r.priority ?? 'normal'), status: String(r.status ?? 'open'),
      assignee_user_id: str(r.assignee_user_id),
      unit_number: str(b.unit_number), buyer_first_name: str(b.first_name), buyer_last_name: str(b.last_name),
      assignee_email: str(a.email), assignee_first_name: str(a.first_name), assignee_last_name: str(a.last_name),
    };
  });
}

/** REST select for index.ts: active tasks due on or before `today` (overdue + due today). */
export function digestRestPath(today: string): string {
  const select = 'id,submission_id,title,due_date,priority,status,assignee_user_id,'
    + 'buyer:buyer_selections(unit_number,first_name,last_name),'
    + 'assignee:profiles!follow_up_tasks_assignee_user_id_fkey(email,first_name,last_name)';
  return `follow_up_tasks?select=${select}&status=in.(open,waiting_buyer,waiting_office)`
    + `&due_date=lte.${today}&order=due_date.asc&limit=2000`;
}

const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, normal: 2 };
const byDueThenPriority = (a: DigestTaskRow, b: DigestTaskRow) =>
  (a.due_date ?? '').localeCompare(b.due_date ?? '') || (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2)
  || (a.unit_number ?? '').localeCompare(b.unit_number ?? '', undefined, { numeric: true });

/**
 * Overdue and due-today active tasks, one group per assignee (by name; "Unassigned" last). Tasks due later, without a
 * date, done or cancelled are left out even if the query returned them.
 */
export function selectDigest(rows: readonly DigestTaskRow[], today: string): DigestPerson[] {
  const groups = new Map<string, DigestPerson>();
  for (const r of rows) {
    if (!isActiveStatus(r.status)) continue;
    const overdue = isOverdue(r, today);
    if (!overdue && !isDueToday(r, today)) continue;
    const key = r.assignee_user_id ?? '';
    let g = groups.get(key);
    if (!g) {
      g = {
        assigneeId: r.assignee_user_id,
        assigneeName: r.assignee_user_id ? (name(r.assignee_first_name, r.assignee_last_name) || r.assignee_email || 'Staff member') : 'Unassigned',
        assigneeEmail: r.assignee_user_id ? r.assignee_email : null,
        overdue: [], dueToday: [],
      };
      groups.set(key, g);
    }
    (overdue ? g.overdue : g.dueToday).push(r);
  }
  const out = [...groups.values()];
  for (const g of out) { g.overdue.sort(byDueThenPriority); g.dueToday.sort(byDueThenPriority); }
  return out.sort((a, b) => (a.assigneeId ? 0 : 1) - (b.assigneeId ? 0 : 1) || a.assigneeName.localeCompare(b.assigneeName));
}

export interface TaskDigestInput {
  people: DigestPerson[];
  today: string;
  portalBase: string;
  /** e.g. "Your tasks for today"; default "Follow-up tasks for today". */
  title?: string;
}
export interface TaskDigestOutput { subject: string; text: string; html: string; card: Json }

export const taskLink = (base: string, submissionId: string, taskId: string) =>
  `${base.replace(/\/+$/, '')}/admin/quotes/${encodeURIComponent(submissionId)}#task-${encodeURIComponent(taskId)}`;
export const tasksPageLink = (base: string) => `${base.replace(/\/+$/, '')}/admin/tasks`;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

const homeOf = (r: DigestTaskRow) => [`Unit ${r.unit_number ?? '—'}`, name(r.buyer_first_name, r.buyer_last_name)].filter(Boolean).join(' · ');
const cardHomeOf = (r: DigestTaskRow) => [`Unit ${cardText(r.unit_number) || '—'}`, cardText(name(r.buyer_first_name, r.buyer_last_name))].filter(Boolean).join(' · ');
const tagsOf = (r: DigestTaskRow, today: string) => {
  const tags: string[] = [];
  if (r.due_date && r.due_date < today) tags.push(`Overdue · due ${formatDueDate(r.due_date, today)} (${relativeDue(r.due_date, today).toLowerCase()})`);
  else tags.push('Due today');
  if (r.priority !== 'normal') tags.push(PRIORITY_LABELS[r.priority as TaskPriority] ?? r.priority);
  if (r.status !== 'open') tags.push(STATUS_LABELS[r.status as TaskStatus] ?? r.status);
  return tags.join(' · ');
};

/** Email (text + html) and a Teams Adaptive Card, grouped by person: overdue first, then due today. */
export function buildTaskDigest(input: TaskDigestInput): TaskDigestOutput {
  const all = input.people.flatMap((p) => [...p.overdue, ...p.dueToday]);
  const overdue = input.people.reduce((n, p) => n + p.overdue.length, 0);
  const dueToday = all.length - overdue;
  const title = input.title ?? 'Follow-up tasks for today';
  const subject = `Tasks: ${overdue} overdue, ${dueToday} due today`;
  const pageLink = tasksPageLink(input.portalBase);
  const dateLine = formatDueDate(input.today);

  const text: string[] = [title, dateLine, ''];
  const html: string[] = [
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1f2937">',
    `<h2 style="margin:0 0 4px">${escapeHtml(title)}</h2><p style="margin:0 0 12px;color:#6b7280">${escapeHtml(dateLine)}</p>`,
  ];
  const cardBody: Json[] = [
    { type: 'TextBlock', text: title, weight: 'Bolder', size: 'Medium', wrap: true },
    { type: 'TextBlock', text: `${dateLine} · ${overdue} overdue, ${dueToday} due today`, isSubtle: true, spacing: 'None', wrap: true },
  ];

  if (!all.length) {
    text.push('Nothing overdue or due today.');
    html.push('<p>Nothing overdue or due today.</p>');
    cardBody.push({ type: 'TextBlock', text: 'Nothing overdue or due today.', wrap: true });
  }
  for (const p of input.people) {
    const rows = [...p.overdue, ...p.dueToday];
    if (!rows.length) continue;
    const head = `${p.assigneeName} — ${p.overdue.length} overdue, ${p.dueToday.length} due today`;
    text.push(head);
    html.push(`<h3 style="margin:16px 0 4px">${escapeHtml(head)}</h3><ul style="margin:0;padding-left:18px">`);
    const items: Json[] = [{ type: 'TextBlock', text: cardText(head), weight: 'Bolder', wrap: true }];
    for (const r of rows) {
      const link = taskLink(input.portalBase, r.submission_id, r.id);
      const isLate = !!r.due_date && r.due_date < input.today;
      const tags = tagsOf(r, input.today);
      text.push(`- ${r.title.trim()} · ${homeOf(r)} · ${tags}`, `  ${link}`);
      html.push(
        `<li style="margin:4px 0"><a href="${escapeHtml(link)}">${escapeHtml(r.title.trim())}</a> · ${escapeHtml(homeOf(r))}`
        + `<br><span style="color:${isLate ? '#b91c1c' : '#6b7280'}">${escapeHtml(tags)}</span></li>`,
      );
      items.push({
        type: 'TextBlock', wrap: true, spacing: 'Small',
        text: `[${cardText(r.title) || 'Task'}](${link}) · ${cardHomeOf(r)}`,
      });
      items.push({ type: 'TextBlock', wrap: true, spacing: 'None', isSubtle: !isLate, text: tags, ...(isLate ? { color: 'Attention' } : {}) });
    }
    text.push('');
    html.push('</ul>');
    cardBody.push({ type: 'Container', separator: true, items });
  }
  text.push(`All tasks: ${pageLink}`);
  html.push(`<p style="margin-top:16px"><a href="${escapeHtml(pageLink)}">Open Tasks</a></p></div>`);

  return {
    subject, text: text.join('\n'), html: html.join(''),
    card: {
      type: 'AdaptiveCard', $schema: ADAPTIVE_CARD_SCHEMA, version: '1.4', msteams: { width: 'Full' },
      body: cardBody,
      actions: [{ type: 'Action.OpenUrl', title: 'Open Tasks', url: pageLink }],
    },
  };
}
