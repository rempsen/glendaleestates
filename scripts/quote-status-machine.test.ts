// Quote status workflow (src/lib/workflow/quoteStatusMachine.ts): every status × every event, guards, forward-only
// system events (parity with the esign-webhook's statusAdvancePatch), legacy statuses read-only, labels and tones.
import { test, expect, describe } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  allowedStaffActions, nextStatus, quoteNotReadyReason, quoteStatusMachine, quoteWorkflowContext, QUOTE_STATUS_OPTIONS,
  STAFF_EVENTS, statusDescription, statusLabel, statusTone, SYSTEM_EVENTS, UNKNOWN_CONTEXT, workflowTimestampPatch,
  type QuoteStatusEvent, type QuoteWorkflowContext, type StaffEventType,
} from '../src/lib/workflow/quoteStatusMachine';
import { normalizeQuoteStatus, QUOTE_STATUSES, quoteStatusRank, type QuoteStatus } from '../src/lib/quoteStatus';
import { BUYER_STATUS_ORDER, statusAdvancePatch } from '../supabase/functions/_shared/esign/documents';
import { snapshotRefusal } from '../src/lib/esignSend';
import { ITEMISE_LOCKED_REASON } from '../src/lib/itemiseQuote';
import { TOTALS_LOADING_TEXT } from '../src/lib/lineTotalsGate';
import type { QuoteLine } from '../src/lib/quoteLines';

const READY: QuoteWorkflowContext = { linesReady: true, linesMessage: null, itemised: true, quoteRefusal: null };
const NOT_ITEMISED: QuoteWorkflowContext = { ...READY, itemised: false };
const REFUSED: QuoteWorkflowContext = { ...READY, quoteRefusal: '1 upgrade line has no amount yet — the total is incomplete.' };
const LOADING: QuoteWorkflowContext = { linesReady: false, linesMessage: TOTALS_LOADING_TEXT, itemised: false, quoteRefusal: null };
const CONTEXTS = { READY, NOT_ITEMISED, REFUSED, LOADING, UNKNOWN_CONTEXT } as const;

const line = (o: Partial<QuoteLine>): QuoteLine => ({
  sort_order: 1, section: 'flooring', location: 'Kitchen', label: 'LVP', unit: 'flat', pricing_mode: 'manual',
  status: 'upgrade', client_visible: true, source: 'wizard', provisional: false, amount: 1000, ...o,
} as QuoteLine);

/** The full table the workflow promises (staff events, guards passing). Missing = refused / ignored. */
const STAFF_TABLE: Record<QuoteStatus, Partial<Record<StaffEventType, QuoteStatus>>> = {
  draft: {},
  submitted: { MARK_REVIEWED: 'reviewed', MARK_QUOTED: 'quoted', SEND_FOR_SIGNATURE: 'submitted' },
  reviewed: { MARK_QUOTED: 'quoted', SEND_FOR_SIGNATURE: 'reviewed', REOPEN: 'submitted' },
  quoted: { MARK_COMPLETED: 'completed', SEND_FOR_SIGNATURE: 'quoted', REOPEN: 'reviewed' },
  completed: { SEND_FOR_SIGNATURE: 'completed', REOPEN: 'quoted' },
};
const GUARDED: ReadonlySet<StaffEventType> = new Set(['MARK_QUOTED', 'SEND_FOR_SIGNATURE']);
const LEGACY = ['in_review', 'cancelled', 'signed', 'SUBMITTED', 'archived'];

describe('shared status constants', () => {
  test('the real values, in order, and the webhook orders by the same list', () => {
    expect([...QUOTE_STATUSES]).toEqual(['draft', 'submitted', 'reviewed', 'quoted', 'completed']);
    expect(BUYER_STATUS_ORDER).toBe(QUOTE_STATUSES);
  });
  test('blank reads as submitted; unknown is null with rank -1', () => {
    expect(normalizeQuoteStatus(null)).toBe('submitted');
    expect(normalizeQuoteStatus('  ')).toBe('submitted');
    expect(normalizeQuoteStatus('quoted')).toBe('quoted');
    for (const s of LEGACY) { expect(normalizeQuoteStatus(s)).toBeNull(); expect(quoteStatusRank(s)).toBe(-1); }
  });
  test('the shared module has zero imports (safe for Deno)', () => {
    const src = readFileSync(join(import.meta.dir, '../supabase/functions/_shared/quoteStatus.ts'), 'utf8');
    expect(src).not.toMatch(/^\s*import\s/m);
  });
  test('the machine has exactly one state per real status', () => {
    expect(Object.keys(quoteStatusMachine.states).sort()).toEqual([...QUOTE_STATUSES].sort());
  });
});

describe('staff events: every status × every event × every context', () => {
  for (const status of QUOTE_STATUSES) {
    for (const type of STAFF_EVENTS) {
      for (const [name, ctx] of Object.entries(CONTEXTS)) {
        test(`${status} + ${type} (${name})`, () => {
          const expected = STAFF_TABLE[status][type];
          const passes = !GUARDED.has(type) || name === 'READY';
          expect(nextStatus(status, { type }, ctx)).toBe(expected && passes ? expected : null);
          const action = allowedStaffActions(status, ctx).find((a) => a.event === type);
          if (!expected) { expect(action).toBeUndefined(); return; }
          expect(action).toBeDefined();
          expect(action!.to).toBe(expected);
          expect(action!.allowed).toBe(passes);
          expect(action!.reason === null).toBe(passes);
          expect(action!.writesStatus).toBe(type !== 'SEND_FOR_SIGNATURE');
        });
      }
    }
  }

  test('menu order follows STAFF_EVENTS', () => {
    expect(allowedStaffActions('reviewed', READY).map((a) => a.event)).toEqual(['MARK_QUOTED', 'SEND_FOR_SIGNATURE', 'REOPEN']);
    expect(allowedStaffActions('draft', READY)).toEqual([]);
  });

  test('refusal reasons: loading first, then itemise, then the snapshot refusal', () => {
    const r = (ctx: QuoteWorkflowContext) => allowedStaffActions('reviewed', ctx).find((a) => a.event === 'MARK_QUOTED')!.reason;
    expect(r(LOADING)).toBe(TOTALS_LOADING_TEXT);
    expect(r(NOT_ITEMISED)).toBe(ITEMISE_LOCKED_REASON);
    expect(r(REFUSED)).toBe(REFUSED.quoteRefusal);
    expect(r({ ...NOT_ITEMISED, quoteRefusal: 'x' })).toBe(ITEMISE_LOCKED_REASON);
    expect(quoteNotReadyReason(READY)).toBeNull();
  });

  test('no context means fail-safe: guarded actions refused, unguarded allowed', () => {
    expect(nextStatus('reviewed', { type: 'MARK_QUOTED' })).toBeNull();
    expect(nextStatus('submitted', { type: 'MARK_REVIEWED' })).toBe('reviewed');
  });

  test('blank status behaves as submitted', () => {
    expect(nextStatus(null, { type: 'MARK_REVIEWED' }, READY)).toBe('reviewed');
    expect(allowedStaffActions('', READY).map((a) => a.event)).toEqual(allowedStaffActions('submitted', READY).map((a) => a.event));
  });

  test('every move except Send can be undone by the machine (Undo toast) or is forward-only by design', () => {
    for (const s of QUOTE_STATUSES) {
      for (const a of allowedStaffActions(s, READY)) {
        if (!a.writesStatus) continue;
        const back = allowedStaffActions(a.to, READY).find((b) => b.writesStatus && b.to === s);
        // MARK_QUOTED straight from submitted steps back to reviewed, not submitted: no one-step undo.
        expect(back !== undefined).toBe(!(s === 'submitted' && a.event === 'MARK_QUOTED'));
      }
    }
  });

  test('labels: plain words; reopen names its destination', () => {
    expect(allowedStaffActions('quoted', READY).map((a) => a.label)).toEqual(['Send for signature…', 'Mark as completed', 'Move back to Reviewed']);
  });
});

describe('system events', () => {
  test('BUYER_SUBMITTED moves draft to submitted and is ignored everywhere else', () => {
    for (const s of QUOTE_STATUSES) {
      for (const ctx of Object.values(CONTEXTS)) {
        expect(nextStatus(s, { type: 'BUYER_SUBMITTED' }, ctx)).toBe(s === 'draft' ? 'submitted' : null);
      }
    }
  });

  test('system events never appear as staff actions', () => {
    for (const s of QUOTE_STATUSES) {
      for (const a of allowedStaffActions(s, READY)) expect((SYSTEM_EVENTS as readonly string[]).includes(a.event)).toBe(false);
    }
  });

  const TARGETS: unknown[] = [undefined, null, 'draft', 'submitted', 'reviewed', 'quoted', 'completed', 'signed', 42, ' quoted '];
  for (const s of [...QUOTE_STATUSES, null] as Array<QuoteStatus | null>) {
    for (const target of TARGETS) {
      test(`ESIGN_SIGNED from ${s} to ${JSON.stringify(target)}: forward only, same as the webhook`, () => {
        const ev: QuoteStatusEvent = { type: 'ESIGN_SIGNED', target };
        const got = nextStatus(s, ev, READY);
        // Forward-only, whatever the context.
        if (got !== null) expect(quoteStatusRank(got)).toBeGreaterThan(quoteStatusRank(s));
        for (const ctx of Object.values(CONTEXTS)) expect(nextStatus(s, ev, ctx)).toBe(got);
        // Parity with the edge function's patch (target parsed the way the webhook parses the setting).
        const parsed = target === undefined ? 'completed' : (typeof target === 'string' && ['reviewed', 'quoted', 'completed'].includes(target.trim()) ? target.trim() : null);
        const patch = statusAdvancePatch({ status: s }, parsed, 'T');
        expect(got).toBe((patch?.status as QuoteStatus | undefined) ?? null);
      });
    }
  }

  test('a completed quote is never pulled back by a signature', () => {
    for (const t of ['reviewed', 'quoted', 'completed']) expect(nextStatus('completed', { type: 'ESIGN_SIGNED', target: t }, READY)).toBeNull();
  });
});

describe('legacy / unknown statuses degrade to read-only', () => {
  for (const s of LEGACY) {
    test(s, () => {
      expect(allowedStaffActions(s, READY)).toEqual([]);
      for (const type of [...STAFF_EVENTS, 'BUYER_SUBMITTED'] as const) expect(nextStatus(s, { type }, READY)).toBeNull();
      expect(nextStatus(s, { type: 'ESIGN_SIGNED', target: 'completed' }, READY)).toBeNull();
      expect(statusTone(s)).toBe('unknown');
      expect(statusLabel(s).length).toBeGreaterThan(0);
      expect(statusDescription(s)).toMatch(/read-only/);
    });
  }
  test('labels are humanised', () => {
    expect(statusLabel('in_review')).toBe('In review');
    expect(statusLabel('cancelled')).toBe('Cancelled');
    expect(statusLabel('SUBMITTED')).toBe('Submitted');
  });
});

describe('labels and tones', () => {
  test('every real status has a distinct label and tone', () => {
    const labels = QUOTE_STATUSES.map(statusLabel);
    const tones = QUOTE_STATUSES.map(statusTone);
    expect(labels).toEqual(['Draft', 'Submitted', 'Reviewed', 'Quoted', 'Completed']);
    expect(new Set(tones).size).toBe(QUOTE_STATUSES.length);
    expect(tones).not.toContain('unknown');
    expect(QUOTE_STATUS_OPTIONS.map((o) => o.value)).toEqual([...QUOTE_STATUSES]);
    expect(statusLabel(null)).toBe('Submitted');
  });
});

describe('quoteWorkflowContext reuses the existing predicates', () => {
  test('loading / error → not ready', () => {
    expect(quoteWorkflowContext({ loading: true, error: null, lines: [], gstRate: 0.05 }).linesReady).toBe(false);
    const e = quoteWorkflowContext({ loading: false, error: 'boom', lines: [], gstRate: 0.05 });
    expect(e.linesReady).toBe(false);
    expect(e.linesMessage).toContain('boom');
  });
  test('itemised from wizard / migration lines; refusal is snapshotRefusal', () => {
    const office = [line({ source: 'office' })];
    expect(quoteWorkflowContext({ loading: false, error: null, lines: office, gstRate: 0.05 }).itemised).toBe(false);
    const priced = [line({})];
    expect(quoteWorkflowContext({ loading: false, error: null, lines: priced, gstRate: 0.05 })).toEqual(READY);
    const unpriced = [line({ amount: null as never })];
    const c = quoteWorkflowContext({ loading: false, error: null, lines: unpriced, gstRate: 0.05 });
    expect(c.quoteRefusal).toBe(snapshotRefusal(unpriced, 0.05));
    expect(c.quoteRefusal).not.toBeNull();
    const pending = [line({ status: 'pending', amount: null as never })];
    expect(quoteWorkflowContext({ loading: false, error: null, lines: pending, gstRate: 0.05 }).quoteRefusal).toBe(snapshotRefusal(pending, 0.05));
    expect(quoteWorkflowContext({ loading: false, error: null, lines: priced, gstRate: null }).quoteRefusal).not.toBeNull();
  });
});

describe('workflowTimestampPatch (the columns the status write stamps)', () => {
  test('stamps every empty milestone up to the target, never overwrites, never on the way back', () => {
    expect(workflowTimestampPatch('reviewed', {}, 'T')).toEqual({ reviewed_at: 'T' });
    expect(workflowTimestampPatch('quoted', { reviewed_at: 'R' }, 'T')).toEqual({ quoted_at: 'T' });
    expect(workflowTimestampPatch('completed', {}, 'T')).toEqual({ reviewed_at: 'T', quoted_at: 'T', completed_at: 'T' });
    expect(workflowTimestampPatch('submitted', {}, 'T')).toEqual({});
    expect(workflowTimestampPatch('quoted', { reviewed_at: 'R', quoted_at: 'Q', completed_at: 'C' }, 'T')).toEqual({});
  });
});
