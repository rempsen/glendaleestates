// Core of task-digest with all I/O injected (tested in scripts/task-digest.test.ts). Mirrors pricing-digest:
//  1. Each assignee with overdue or due-today tasks is emailed their own list.
//  2. The digest recipients (portal_settings.pricing_digest_recipients) get the summary grouped by person, also posted
//     to the Teams webhook (portal_settings.teams_webhook_url) when set.
import { teamsMessage } from '../_shared/adaptiveCard.ts';
import { safeEqual, type HeaderSource } from '../_shared/internalAuth.ts';
import { winnipegToday } from '../_shared/taskDates.ts';
import { buildTaskDigest, selectDigest, type DigestTaskRow } from './digest.ts';

export type SendResult = { ok: true } | { ok: false; error: string };
export interface HandlerResult { status: number; body: Record<string, unknown> }
export interface TaskDigestSettings { teamsUrl: string | null; recipients: string[] }

export interface TaskDigestDeps {
  portalBase: string;
  now(): Date;
  loadSettings(): Promise<TaskDigestSettings>;
  /** Active tasks due on or before `today` (Winnipeg). */
  loadDue(today: string): Promise<DigestTaskRow[]>;
  sendEmail(msg: { to: string[]; subject: string; html: string; text: string }): Promise<SendResult>;
  postTeams(url: string, body: unknown): Promise<SendResult>;
}

/** Gate (same as pricing-digest): header x-internal-secret equals env INTERNAL_SECRET; unset secret refuses all. */
export function taskDigestAuthorized(req: HeaderSource, secret: string | undefined): boolean {
  const got = req.headers.get('x-internal-secret');
  return !!secret && !!got && safeEqual(got, secret);
}

export async function handleTaskDigest(deps: TaskDigestDeps): Promise<HandlerResult> {
  const today = winnipegToday(deps.now());
  const people = selectDigest(await deps.loadDue(today), today);
  const total = people.reduce((n, p) => n + p.overdue.length + p.dueToday.length, 0);
  const overdue = people.reduce((n, p) => n + p.overdue.length, 0);
  if (!total) return { status: 200, body: { ok: true, today, tasks: 0, overdue: 0, emailed: [], summarySent: false } };

  const settings = await deps.loadSettings();
  const errors: string[] = [];
  const emailed: string[] = [];

  for (const p of people) {
    if (!p.assigneeId) continue; // unassigned: nobody to email; they are in the summary
    if (!p.assigneeEmail) { errors.push(`${p.assigneeName}: no email`); continue; }
    const mine = buildTaskDigest({ people: [p], today, portalBase: deps.portalBase, title: 'Your tasks for today' });
    const r = await deps.sendEmail({ to: [p.assigneeEmail], subject: mine.subject, html: mine.html, text: mine.text });
    if (r.ok) emailed.push(p.assigneeEmail);
    else errors.push(`${p.assigneeEmail}: ${r.error}`);
  }

  const summary = buildTaskDigest({ people, today, portalBase: deps.portalBase });
  let summarySent = false;
  if (settings.recipients.length) {
    const r = await deps.sendEmail({ to: settings.recipients, subject: summary.subject, html: summary.html, text: summary.text });
    if (r.ok) summarySent = true;
    else errors.push(`summary: ${r.error}`);
  }
  let teamsSent = false;
  if (settings.teamsUrl) {
    const r = await deps.postTeams(settings.teamsUrl, teamsMessage(summary.card));
    if (r.ok) teamsSent = true;
    else errors.push(`teams: ${r.error}`);
  }
  if (!settings.recipients.length && !settings.teamsUrl) errors.push('summary: no digest recipients or Teams webhook');

  const delivered = emailed.length > 0 || summarySent || teamsSent;
  const body = { ok: errors.length === 0, today, tasks: total, overdue, emailed, summarySent, teamsSent, ...(errors.length ? { errors } : {}) };
  return { status: delivered ? 200 : 502, body };
}
