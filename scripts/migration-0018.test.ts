// upgrade/tasks: migration 0018 follow_up_tasks — table shape, checks, RLS, realtime, idempotent backfill, journal.
// Static checks only (scripts/rls-smoke runs SQL against a local Supabase).
import { test, expect, describe } from 'bun:test';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { splitSqlStatements, stripLeadingComments } from './lib/parseSql';
import { TASK_PRIORITIES, TASK_STATUSES } from '../supabase/functions/_shared/taskDates';
import { EDITABLE_TASK_KEYS, TASK_TITLE_MAX } from '../src/lib/tasks/tasksApi';

const root = join(import.meta.dir, '..');
const migDir = join(root, 'drizzle/migrations');
const metaDir = join(migDir, 'meta');
const sqlPath = join(migDir, '0018_follow_up_tasks.sql');
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

describe('migration 0018 follow_up_tasks', () => {
  const sql = existsSync(sqlPath) ? readFileSync(sqlPath, 'utf8') : '';
  const stmts = splitSqlStatements(sql).map(stripLeadingComments).map(squash);
  const all = stmts.join('\n');
  const create = stmts.find((s) => s.startsWith('CREATE TABLE IF NOT EXISTS public.follow_up_tasks')) ?? '';
  const policy = (name: string) => stmts.find((s) => s.startsWith(`CREATE POLICY "${name}"`)) ?? '';

  test('table columns, defaults and references', () => {
    for (const frag of [
      'id uuid PRIMARY KEY DEFAULT gen_random_uuid()',
      'submission_id uuid NOT NULL REFERENCES public.buyer_selections(id) ON DELETE CASCADE',
      'quote_line_id uuid REFERENCES public.quote_lines(id) ON DELETE SET NULL',
      'title text NOT NULL', 'details text',
      'assignee_user_id uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL',
      'due_date date', "priority text NOT NULL DEFAULT 'normal'", "status text NOT NULL DEFAULT 'open'",
      'client_visible boolean NOT NULL DEFAULT false', 'created_by uuid DEFAULT auth.uid()',
      'created_at timestamptz NOT NULL DEFAULT now()', 'updated_at timestamptz NOT NULL DEFAULT now()',
      'completed_at timestamptz', 'legacy_id text UNIQUE',
    ]) expect(create).toContain(frag);
  });

  test('checks agree with the TypeScript enums and title limit', () => {
    expect(create).toContain(`CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND ${TASK_TITLE_MAX})`);
    expect(create).toContain(`CHECK (priority IN (${TASK_PRIORITIES.map((p) => `'${p}'`).join(', ')}))`);
    expect(create).toContain(`CHECK (status IN (${TASK_STATUSES.map((p) => `'${p}'`).join(', ')}))`);
    for (const k of EDITABLE_TASK_KEYS) expect(create).toContain(`${k} `);
  });

  test('indexes', () => {
    expect(all).toContain('CREATE INDEX IF NOT EXISTS follow_up_tasks_assignee_idx ON public.follow_up_tasks (assignee_user_id, status, due_date)');
    expect(all).toContain('CREATE INDEX IF NOT EXISTS follow_up_tasks_submission_idx ON public.follow_up_tasks (submission_id)');
  });

  test('idempotent: every CREATE POLICY / TRIGGER follows its DROP IF EXISTS', () => {
    stmts.forEach((s, i) => {
      const m = /^CREATE (POLICY|TRIGGER) ("[^"]+"|\S+) ON (\S+)/.exec(s);
      if (m) expect(stmts[i - 1]).toBe(`DROP ${m[1]} IF EXISTS ${m[2]} ON ${m[3]}`);
    });
    expect(all).not.toMatch(/CREATE TABLE (?!IF NOT EXISTS)|CREATE INDEX (?!IF NOT EXISTS)|CREATE FUNCTION/);
  });

  test('RLS: staff CRUD via is_staff, delete creator-or-admin, buyers get nothing, no SECURITY DEFINER', () => {
    expect(all).toContain('ALTER TABLE public.follow_up_tasks ENABLE ROW LEVEL SECURITY');
    expect(policy('Staff view follow-up tasks')).toContain('FOR SELECT TO authenticated USING (public.is_staff(auth.uid()))');
    expect(policy('Staff add follow-up tasks')).toContain('FOR INSERT TO authenticated WITH CHECK (public.is_staff(auth.uid()))');
    expect(policy('Staff update follow-up tasks')).toContain('FOR UPDATE TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()))');
    expect(policy('Creator or admin delete follow-up tasks')).toContain(
      "FOR DELETE TO authenticated USING ((public.is_staff(auth.uid()) AND created_by = auth.uid()) OR public.has_role(auth.uid(), 'admin'))",
    );
    expect(stmts.filter((s) => s.startsWith('CREATE POLICY'))).toHaveLength(4);
    expect(all).not.toMatch(/SECURITY DEFINER/i);
    expect(all).not.toMatch(/auth\.jwt\(\)| TO (anon|public)\b(?!\.)/);
  });

  test('triggers: updated_at, completed_at stamp, creator frozen', () => {
    expect(all).toContain('CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.follow_up_tasks FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()');
    expect(all).toContain('CREATE TRIGGER follow_up_tasks_stamp BEFORE INSERT OR UPDATE ON public.follow_up_tasks');
    const fn = stmts.find((s) => s.startsWith('CREATE OR REPLACE FUNCTION public.follow_up_tasks_stamp()')) ?? '';
    expect(fn).toContain('NEW.created_by := OLD.created_by');
    expect(fn).toContain("IF NEW.status = 'done' THEN");
    expect(fn).toContain('NEW.completed_at := NULL');
  });

  test('realtime publication add is guarded', () => {
    expect(all).toMatch(/IF NOT EXISTS \( SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'follow_up_tasks' \) THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.follow_up_tasks/);
  });

  test('backfill: from custom_pricing.followUps, tolerant of bad JSON, keyed on legacy_id, never touches the JSON', () => {
    const ins = stmts.find((s) => s.startsWith('INSERT INTO public.follow_up_tasks')) ?? '';
    expect(ins).toContain("jsonb_typeof(bs.custom_pricing -> 'followUps') = 'array'");
    expect(ins).toContain("btrim(left(btrim(f.value ->> 'text'), 300)),");
    expect(ins).toContain("CASE WHEN f.value -> 'done' = 'true'::jsonb THEN 'done' ELSE 'open' END");
    expect(ins).toContain("coalesce(f.value -> 'clientVisible' = 'true'::jsonb, false)");
    expect(ins).toContain("bs.id::text || ':' || coalesce(nullif(f.value ->> 'id', ''), 'idx' || f.ord::text)");
    expect(ins).toContain("btrim(coalesce(f.value ->> 'text', '')) <> ''");
    expect(ins).toMatch(/ON CONFLICT \(legacy_id\) DO NOTHING$/);
    expect(all).not.toMatch(/UPDATE public\.buyer_selections|DELETE FROM/i);
  });

  test('backfill: a long note cut on a space still passes the title check, and its full text is kept in details', () => {
    const ins = stmts.find((s) => s.startsWith('INSERT INTO public.follow_up_tasks')) ?? '';
    expect(ins).toContain('(submission_id, title, details, status, client_visible, created_by, legacy_id)');
    // The title is trimmed again AFTER the cut: no bare left(...) may be selected as the title.
    expect(ins).toContain(`SELECT bs.id, btrim(left(btrim(f.value ->> 'text'), ${TASK_TITLE_MAX})),`);
    expect(ins).not.toMatch(/SELECT bs\.id, left\(/);
    expect(ins).toContain(
      `CASE WHEN char_length(btrim(f.value ->> 'text')) > ${TASK_TITLE_MAX} THEN btrim(f.value ->> 'text') END,`,
    );
    // The same expression in TypeScript, on the shape that failed (character 300 is a space).
    const btrim = (v: string) => v.replace(/^ +| +$/g, '');
    const title = (text: string) => btrim(btrim(text).slice(0, TASK_TITLE_MAX));
    const details = (text: string) => (btrim(text).length > TASK_TITLE_MAX ? btrim(text) : null);
    const passesCheck = (t: string) => t === btrim(t) && t.length >= 1 && t.length <= TASK_TITLE_MAX;
    const long = `${'x'.repeat(TASK_TITLE_MAX - 1)} and the rest of a long follow-up note`;
    expect(passesCheck(btrim(long).slice(0, TASK_TITLE_MAX))).toBe(false); // the old expression
    expect(passesCheck(title(long))).toBe(true);
    expect(title(long)).toBe('x'.repeat(TASK_TITLE_MAX - 1));
    expect(details(long)).toBe(long);
    expect(details('  short note ')).toBeNull();
    expect(title('  short note ')).toBe('short note');
  });

  test('journal entry 18 follows 17; snapshot 0018 chains from the last snapshot (0016; 0017 has none)', () => {
    const journal = readJson(join(metaDir, '_journal.json'));
    const e17 = journal.entries.find((e: { idx: number }) => e.idx === 17);
    const e18 = journal.entries.find((e: { idx: number }) => e.idx === 18);
    expect(e18).toEqual({ idx: 18, version: '7', when: 1796400000000, tag: '0018_follow_up_tasks', breakpoints: true });
    expect(e18.when).toBeGreaterThan(e17.when);
    expect(journal.entries.map((e: { idx: number }) => e.idx)).toEqual(journal.entries.map((_: unknown, i: number) => i));
    const files = readdirSync(migDir).filter((f) => f.endsWith('.sql'));
    for (const e of journal.entries) expect(files).toContain(`${e.tag}.sql`);
    const s16 = readJson(join(metaDir, '0016_snapshot.json'));
    const s18 = readJson(join(metaDir, '0018_snapshot.json'));
    expect(s18.prevId).toBe(s16.id);
    expect(s18.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(s18.tables).toEqual({});
  });

  test('generated types list follow_up_tasks with every column', () => {
    const types = readFileSync(join(root, 'src/integrations/supabase/types.ts'), 'utf8');
    const block = types.slice(types.indexOf('      follow_up_tasks: {'), types.indexOf('      portal_settings: {'));
    for (const c of ['assignee_user_id', 'client_visible', 'completed_at', 'created_by', 'details', 'due_date', 'legacy_id', 'priority', 'quote_line_id', 'status', 'submission_id', 'title', 'updated_at']) {
      expect(block).toContain(`          ${c}: `);
    }
    expect(block).toContain('          title: string\n          updated_at?: string');
  });
});
