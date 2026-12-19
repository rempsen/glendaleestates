// upgrade/tasks: task-digest builders (supabase/functions/task-digest/digest.ts) and handler with injected I/O.
import { test, expect, describe } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildTaskDigest, digestRestPath, digestRowsFromRest, selectDigest, taskLink, tasksPageLink, type DigestTaskRow,
} from '../supabase/functions/task-digest/digest';
import { handleTaskDigest, taskDigestAuthorized, type TaskDigestDeps } from '../supabase/functions/task-digest/handler';

const TODAY = '2026-12-21'; // Monday
const NOW = new Date('2026-12-21T12:00:00Z'); // 07:00 Winnipeg
const BASE = 'https://portal.example/';

const row = (over: Partial<DigestTaskRow> = {}): DigestTaskRow => ({
  id: 't1', submission_id: 's24', title: 'Confirm grout colour', due_date: TODAY, priority: 'normal', status: 'open',
  assignee_user_id: 'u-brian', unit_number: '24', buyer_first_name: 'Jane', buyer_last_name: 'Safiniuk',
  assignee_email: 'brian@bmdmaterials.com', assignee_first_name: 'Brian', assignee_last_name: 'Chornoboy', ...over,
});

const rows: DigestTaskRow[] = [
  row(),
  row({ id: 't2', due_date: '2026-12-18', priority: 'urgent', status: 'waiting_buyer', title: 'Chase stair nosing sample' }),
  row({ id: 't3', due_date: '2026-12-22', title: 'Tomorrow, not in digest' }),
  row({ id: 't4', due_date: null, title: 'No date, not in digest' }),
  row({ id: 't5', due_date: '2026-12-01', status: 'done', title: 'Done, not in digest' }),
  row({ id: 't6', assignee_user_id: 'u-noni', assignee_email: 'noni@bmdmaterials.com', assignee_first_name: 'Noni', assignee_last_name: 'A', unit_number: '7', title: 'Send revised quote' }),
  row({ id: 't7', assignee_user_id: null, assignee_email: null, assignee_first_name: null, assignee_last_name: null, due_date: '2026-12-20', title: 'Unassigned overdue' }),
];

describe('selectDigest', () => {
  test('only active overdue / due-today tasks, grouped by person, Unassigned last, overdue sorted first', () => {
    const people = selectDigest(rows, TODAY);
    expect(people.map((p) => p.assigneeName)).toEqual(['Brian Chornoboy', 'Noni A', 'Unassigned']);
    expect(people[0].overdue.map((r) => r.id)).toEqual(['t2']);
    expect(people[0].dueToday.map((r) => r.id)).toEqual(['t1']);
    expect(people[2]).toMatchObject({ assigneeId: null, assigneeEmail: null });
    const ids = people.flatMap((p) => [...p.overdue, ...p.dueToday].map((r) => r.id)).sort();
    expect(ids).toEqual(['t1', 't2', 't6', 't7']);
  });
});

describe('buildTaskDigest', () => {
  const out = buildTaskDigest({ people: selectDigest(rows, TODAY), today: TODAY, portalBase: BASE });

  test('subject and counts', () => {
    expect(out.subject).toBe('Tasks: 2 overdue, 2 due today');
    expect(out.text).toContain('Brian Chornoboy — 1 overdue, 1 due today');
    expect(out.text).toContain('Overdue · due Fri, Dec 18 (3 days ago) · Urgent · Waiting on buyer');
    expect(out.text).toContain(`All tasks: ${tasksPageLink(BASE)}`);
  });

  test('links go to the console with a task anchor', () => {
    expect(taskLink(BASE, 's24', 't2')).toBe('https://portal.example/admin/quotes/s24#task-t2');
    expect(out.text).toContain('https://portal.example/admin/quotes/s24#task-t2');
    expect(out.card.actions).toEqual([{ type: 'Action.OpenUrl', title: 'Open Tasks', url: 'https://portal.example/admin/tasks' }]);
  });

  test('card is an Adaptive Card 1.4; overdue lines use Attention', () => {
    expect(out.card).toMatchObject({ type: 'AdaptiveCard', version: '1.4' });
    const json = JSON.stringify(out.card);
    expect(json).toContain('"color":"Attention"');
  });

  test('buyer / title text is card-safe (no markdown, no URLs) and HTML-escaped in email', () => {
    const evil = row({ title: 'Call **now** [x](https://evil.example) <b>', buyer_first_name: 'Ja_ne', buyer_last_name: 'www.spam.example' });
    const o = buildTaskDigest({ people: selectDigest([evil], TODAY), today: TODAY, portalBase: BASE });
    const json = JSON.stringify(o.card);
    expect(json).not.toContain('evil.example');
    expect(json).not.toContain('spam.example');
    expect(json).not.toContain('**');
    expect(json).toContain('(link removed)');
    expect(o.html).toContain('&lt;b&gt;');
    expect(o.html).not.toContain('<b>');
  });

  test('empty digest says so', () => {
    const o = buildTaskDigest({ people: [], today: TODAY, portalBase: BASE });
    expect(o.subject).toBe('Tasks: 0 overdue, 0 due today');
    expect(o.text).toContain('Nothing overdue or due today.');
  });

  test('never prints buyer contact details or task details (inputs do not carry them)', () => {
    expect(out.text).not.toMatch(/@(?!bmdmaterials)/);
  });
});

describe('REST mapping', () => {
  test('digestRestPath asks for active tasks due on or before today with both embeds', () => {
    const p = digestRestPath(TODAY);
    expect(p).toContain('status=in.(open,waiting_buyer,waiting_office)');
    expect(p).toContain(`due_date=lte.${TODAY}`);
    expect(p).toContain('buyer:buyer_selections(unit_number,first_name,last_name)');
    expect(p).toContain('assignee:profiles!follow_up_tasks_assignee_user_id_fkey(email,first_name,last_name)');
  });
  test('digestRowsFromRest flattens embeds and drops rows without ids', () => {
    expect(digestRowsFromRest([
      { id: 't1', submission_id: 's1', title: 'A', due_date: TODAY, priority: 'high', status: 'open', assignee_user_id: 'u1',
        buyer: { unit_number: '3', first_name: 'J', last_name: 'S' }, assignee: [{ email: 'b@x', first_name: 'B', last_name: null }] },
      { submission_id: 's1' },
    ])).toEqual([{
      id: 't1', submission_id: 's1', title: 'A', due_date: TODAY, priority: 'high', status: 'open', assignee_user_id: 'u1',
      unit_number: '3', buyer_first_name: 'J', buyer_last_name: 'S', assignee_email: 'b@x', assignee_first_name: 'B', assignee_last_name: null,
    }]);
  });
});

describe('handleTaskDigest', () => {
  const deps = (over: Partial<TaskDigestDeps> = {}) => {
    const emails: Array<{ to: string[]; subject: string }> = [];
    const teams: unknown[] = [];
    const asked: string[] = [];
    const d: TaskDigestDeps = {
      portalBase: BASE,
      now: () => NOW,
      loadSettings: async () => ({ teamsUrl: 'https://teams.example/hook', recipients: ['dan@bmdmaterials.com'] }),
      loadDue: async (today) => { asked.push(today); return rows; },
      sendEmail: async (m) => { emails.push(m); return { ok: true }; },
      postTeams: async (_u, b) => { teams.push(b); return { ok: true }; },
      ...over,
    };
    return { d, emails, teams, asked };
  };

  test('emails each assignee their own list, then the summary; posts the card to Teams', async () => {
    const x = deps();
    const r = await handleTaskDigest(x.d);
    expect(x.asked).toEqual([TODAY]);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, tasks: 4, overdue: 2, emailed: ['brian@bmdmaterials.com', 'noni@bmdmaterials.com'], summarySent: true, teamsSent: true });
    expect(x.emails.map((e) => e.to)).toEqual([['brian@bmdmaterials.com'], ['noni@bmdmaterials.com'], ['dan@bmdmaterials.com']]);
    expect(x.teams).toHaveLength(1);
    expect((x.teams[0] as { type: string }).type).toBe('message');
  });

  test('nothing due: no sends, 200', async () => {
    const x = deps({ loadDue: async () => [] });
    const r = await handleTaskDigest(x.d);
    expect(r).toEqual({ status: 200, body: { ok: true, today: TODAY, tasks: 0, overdue: 0, emailed: [], summarySent: false } });
    expect(x.emails).toHaveLength(0);
  });

  test('all deliveries failing → 502 with errors', async () => {
    const x = deps({ sendEmail: async () => ({ ok: false, error: 'down' }), postTeams: async () => ({ ok: false, error: 'Teams HTTP 500' }) });
    const r = await handleTaskDigest(x.d);
    expect(r.status).toBe(502);
    expect((r.body.errors as string[]).length).toBeGreaterThan(0);
  });

  test('gate: x-internal-secret must equal INTERNAL_SECRET; unset secret refuses everything', () => {
    const req = (v: string | null) => ({ headers: { get: (n: string) => (n === 'x-internal-secret' ? v : null) } });
    expect(taskDigestAuthorized(req('s3cret'), 's3cret')).toBe(true);
    expect(taskDigestAuthorized(req('nope'), 's3cret')).toBe(false);
    expect(taskDigestAuthorized(req(null), 's3cret')).toBe(false);
    expect(taskDigestAuthorized(req(''), '')).toBe(false);
    expect(taskDigestAuthorized(req('x'), undefined)).toBe(false);
  });
});

describe('deployment wiring', () => {
  const root = join(import.meta.dir, '..');
  test('workflow: weekdays 12:00 UTC, same secrets as pricing-digest, posts to task-digest', () => {
    const y = readFileSync(join(root, '.github/workflows/task-digest.yml'), 'utf8');
    expect(y).toContain("cron: '0 12 * * 1-5'");
    expect(y).toContain('secrets.SUPABASE_URL');
    expect(y).toContain('secrets.INTERNAL_SECRET');
    expect(y).toContain('/functions/v1/task-digest');
    expect(y).not.toContain('secrets.SUPABASE_SERVICE_ROLE');
  });
  test('config.toml: verify_jwt = false (gated in-function)', () => {
    expect(readFileSync(join(root, 'supabase/config.toml'), 'utf8')).toContain('[functions.task-digest]\nverify_jwt = false');
  });
});
