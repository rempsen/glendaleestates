// Console upgrade: migration 0019 (custom-price fields on quote_lines, quote_notes timeline) and the guards that keep
// the custom-price reason / original price STAFF-ONLY: never in buyer outputs, AI prompts or QuickBooks.
// Never run against a database here (scripts/rls-smoke does that locally).
import { test, expect, describe } from 'bun:test';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { splitSqlStatements, stripLeadingComments } from './lib/parseSql';
import type { QuoteLine } from '../supabase/functions/_shared/quoteLines.ts';
import { estimateLinesFromQuoteLines } from '../supabase/functions/_shared/qboLinesMap.ts';
import { buildLineRows } from '../supabase/functions/_shared/lineRenderRows.ts';
import { sanitizeChangesForAi } from '../supabase/functions/_shared/sanitizeChangesForAi.ts';
import { LINE_SELECT } from '../supabase/functions/summarize-upgrade-requests/prompt.ts';
import { buyerSafeLines } from '../src/lib/esignSend';
import { toBuyerLine } from '../src/lib/myQuoteModel';

const root = join(import.meta.dir, '..');
const sqlPath = join(root, 'drizzle/migrations/0019_console_notes.sql');
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const SECRET = 'SECRET-REASON builder discount';

describe('migration 0019', () => {
  const sql = existsSync(sqlPath) ? readFileSync(sqlPath, 'utf8') : '';
  const stmts = splitSqlStatements(sql).map(stripLeadingComments).map(squash);
  const all = stmts.join('\n');
  const policy = (name: string) => stmts.find((s) => s.startsWith(`CREATE POLICY "${name}"`)) ?? '';

  test('quote_lines gets the three nullable custom-price columns, idempotently', () => {
    for (const c of ['price_override_reason text', 'original_amount numeric', 'original_unit_price numeric']) {
      expect(stmts).toContain(`ALTER TABLE public.quote_lines ADD COLUMN IF NOT EXISTS ${c}`);
    }
    expect(all).toContain('DROP CONSTRAINT IF EXISTS quote_lines_price_override_reason_check');
  });

  test('quote_notes table: fk cascade, body 1–4000, visibility internal|buyer default internal, soft delete', () => {
    const t = stmts.find((s) => s.startsWith('CREATE TABLE IF NOT EXISTS public.quote_notes')) ?? '';
    expect(t).toContain('submission_id uuid NOT NULL REFERENCES public.buyer_selections(id) ON DELETE CASCADE');
    expect(t).toContain("visibility text NOT NULL DEFAULT 'internal'");
    expect(t).toContain('pinned boolean NOT NULL DEFAULT false');
    expect(t).toContain('author_user_id uuid DEFAULT auth.uid()');
    expect(t).toContain('deleted_at timestamptz');
    expect(t).toContain('CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000)');
    expect(t).toContain("CHECK (visibility IN ('internal', 'buyer'))");
  });

  test('RLS: staff read all, insert own, update / delete own or admin; no buyer policy', () => {
    expect(all).toContain('ALTER TABLE public.quote_notes ENABLE ROW LEVEL SECURITY');
    expect(policy('Staff view quote notes')).toContain('FOR SELECT TO authenticated USING (public.is_staff(auth.uid()))');
    expect(policy('Staff add own quote notes')).toContain('WITH CHECK (public.is_staff(auth.uid()) AND author_user_id = auth.uid())');
    const own = "(author_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))";
    expect(policy('Staff update own quote notes')).toContain(`USING (public.is_staff(auth.uid()) AND ${own}) WITH CHECK`);
    expect(policy('Staff delete own quote notes')).toContain(`FOR DELETE TO authenticated USING (public.is_staff(auth.uid()) AND ${own})`);
    const creates = stmts.filter((s) => s.startsWith('CREATE POLICY'));
    expect(creates).toHaveLength(4);
    expect(all).not.toMatch(/auth\.jwt\(\)/); // no buyer (email-matched) access
    for (const c of creates) {
      const name = c.match(/CREATE POLICY "([^"]+)"/)![1];
      expect(stmts[stmts.indexOf(c) - 1]).toBe(`DROP POLICY IF EXISTS "${name}" ON public.quote_notes`);
    }
  });

  test('author and identity are trigger-stamped and immutable', () => {
    const fn = stmts.find((s) => s.startsWith('CREATE OR REPLACE FUNCTION public.quote_notes_stamp()')) ?? '';
    expect(fn).toContain('NEW.author_user_id := COALESCE(auth.uid(), NEW.author_user_id)');
    for (const c of ['id', 'submission_id', 'author_user_id', 'author_name', 'created_at']) expect(fn).toContain(`NEW.${c} := OLD.${c}`);
    expect(stmts).toContain('DROP TRIGGER IF EXISTS quote_notes_stamp ON public.quote_notes');
  });

  test('nothing destructive', () => {
    expect(all).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE|DELETE FROM|UPDATE public\./i);
  });

  test('the buyer RPC (0006) does not return the custom-price fields', () => {
    const rpc = readFileSync(join(root, 'drizzle/migrations/0006_quote_lines.sql'), 'utf8');
    const body = rpc.slice(rpc.indexOf('FUNCTION public.get_my_quote_lines()'), rpc.indexOf('ALTER FUNCTION public.get_my_quote_lines()'));
    expect(body).not.toMatch(/price_override_reason|original_amount|original_unit_price/);
  });
});

const line = (over: Partial<QuoteLine & Record<string, unknown>> = {}) => ({
  id: 'l1', sort_order: 10, section: 'flooring', location: 'Living Room', label: 'Premium LVP', product_name: 'Oak',
  product_colour: 'Natural', quantity: null, unit: 'flat', unit_price: null, amount: 900, pricing_mode: 'manual',
  status: 'upgrade', client_visible: true, client_note: 'Includes transitions', internal_note: null, source: 'office',
  provisional: false, price_override_reason: SECRET, original_amount: 123456.78, original_unit_price: 98.76, ...over,
}) as unknown as QuoteLine;

describe('custom-price reason and original price stay staff-only', () => {
  test('buyer render rows (PDF / Word / email / my-quote) never carry them', () => {
    const out = JSON.stringify(buildLineRows([line()], { buyerView: true, gstRate: 0.05 }));
    expect(out).not.toContain('SECRET-REASON');
    expect(out).not.toContain('123,456.78');
    expect(out).not.toContain('98.76');
  });
  test('the e-sign buyer PDF lines are stripped', () => {
    const [l] = buyerSafeLines([line()]) as unknown as Array<Record<string, unknown>>;
    expect(l.price_override_reason).toBeNull();
    expect(l.original_amount).toBeNull();
    expect(l.original_unit_price).toBeNull();
  });
  test('the /my-quote allow-list drops them', () => {
    const b = toBuyerLine({ ...(line() as unknown as Record<string, unknown>) } as never) as unknown as Record<string, unknown>;
    expect('price_override_reason' in b || 'original_amount' in b || 'original_unit_price' in b).toBe(false);
  });
  test('QuickBooks descriptions never carry them', () => {
    const r = estimateLinesFromQuoteLines([line()], { gstRate: 0.05 });
    expect(JSON.stringify(r)).not.toContain('SECRET-REASON');
    expect(JSON.stringify(r)).not.toContain('123456.78');
  });
  test('the AI prompt never selects them and the change log strips them', () => {
    for (const k of ['price_override_reason', 'original_amount', 'original_unit_price', 'internal_note']) {
      expect(LINE_SELECT as readonly string[]).not.toContain(k);
    }
    const changes = {
      line_id: 'l1',
      old: { amount: 1000, price_override_reason: null, original_amount: null },
      new: { amount: 900, price_override_reason: SECRET, original_amount: 1000, original_unit_price: 10 },
    };
    const s = JSON.stringify(sanitizeChangesForAi(changes));
    expect(s).not.toContain('price_override_reason');
    expect(s).not.toContain('original_amount');
    expect(s).not.toContain('original_unit_price');
    expect(s).toContain('"amount":900');
  });
  test('quote_notes never reach a prompt or a buyer RPC', () => {
    const prompt = readFileSync(join(root, 'supabase/functions/summarize-upgrade-requests/prompt.ts'), 'utf8');
    const handler = readFileSync(join(root, 'supabase/functions/summarize-upgrade-requests/handler.ts'), 'utf8');
    expect(prompt + handler).not.toContain('quote_notes');
  });
});
