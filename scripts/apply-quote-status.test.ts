// applyStaffStatusEvent: the machine decides; the write is conditional on the status the user saw.
import { test, expect, describe } from 'bun:test';
import { applyStaffStatusEvent, STATUS_CONFLICT_MESSAGE } from '../src/lib/workflow/applyQuoteStatus';
import type { QuoteWorkflowContext } from '../src/lib/workflow/quoteStatusMachine';

const READY: QuoteWorkflowContext = { linesReady: true, linesMessage: null, itemised: true, quoteRefusal: null };

function fakeClient(result: { data: unknown; error: unknown }) {
  const calls: Array<[string, ...unknown[]]> = [];
  const chain: Record<string, (...a: unknown[]) => unknown> = {};
  for (const m of ['update', 'eq', 'or', 'select']) chain[m] = (...a: unknown[]) => { calls.push([m, ...a]); return chain; };
  chain.maybeSingle = () => { calls.push(['maybeSingle']); return Promise.resolve(result); };
  return { calls, client: { from: (t: string) => { calls.push(['from', t]); return chain; } } };
}

const base = { submissionId: 'S', context: READY, timestamps: {}, nowIso: 'T' } as const;

describe('applyStaffStatusEvent', () => {
  test('writes status + empty milestones, conditional on the seen status, and returns updated_at', async () => {
    const f = fakeClient({ data: { updated_at: 'U' }, error: null });
    const r = await applyStaffStatusEvent(f.client, { ...base, currentStatus: 'submitted', event: 'MARK_QUOTED' });
    expect(r).toEqual({ ok: true, status: 'quoted', patch: { status: 'quoted', reviewed_at: 'T', quoted_at: 'T' }, updatedAt: 'U' });
    expect(f.calls).toEqual([
      ['from', 'buyer_selections'], ['update', { status: 'quoted', reviewed_at: 'T', quoted_at: 'T' }],
      ['eq', 'id', 'S'], ['eq', 'status', 'submitted'], ['select', 'updated_at'], ['maybeSingle'],
    ]);
  });
  test('a blank status matches NULL or empty', async () => {
    const f = fakeClient({ data: { updated_at: 'U' }, error: null });
    await applyStaffStatusEvent(f.client, { ...base, currentStatus: null, event: 'MARK_REVIEWED' });
    expect(f.calls).toContainEqual(['or', 'status.is.null,status.eq.']);
  });
  test('refused by the machine: no write', async () => {
    const f = fakeClient({ data: null, error: null });
    for (const [s, e] of [['draft', 'MARK_REVIEWED'], ['completed', 'MARK_QUOTED'], ['in_review', 'REOPEN']] as const) {
      const r = await applyStaffStatusEvent(f.client, { ...base, currentStatus: s, event: e });
      expect(r.ok).toBe(false);
    }
    const g = await applyStaffStatusEvent(f.client, { ...base, context: { ...READY, itemised: false }, currentStatus: 'reviewed', event: 'MARK_QUOTED' });
    expect(g).toMatchObject({ ok: false, reason: 'not_allowed' });
    expect(f.calls).toEqual([]);
  });
  test('no row matched → conflict; error → error', async () => {
    const c = await applyStaffStatusEvent(fakeClient({ data: null, error: null }).client, { ...base, currentStatus: 'quoted', event: 'REOPEN' });
    expect(c).toEqual({ ok: false, reason: 'conflict', message: STATUS_CONFLICT_MESSAGE });
    const e = await applyStaffStatusEvent(fakeClient({ data: null, error: { message: 'rls' } }).client, { ...base, currentStatus: 'quoted', event: 'REOPEN' });
    expect(e).toEqual({ ok: false, reason: 'error', message: 'rls' });
  });
  test('reopen stamps nothing', async () => {
    const f = fakeClient({ data: { updated_at: 'U' }, error: null });
    const r = await applyStaffStatusEvent(f.client, { ...base, currentStatus: 'completed', event: 'REOPEN' });
    expect(r).toMatchObject({ ok: true, patch: { status: 'quoted' } });
  });
});
