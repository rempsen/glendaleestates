// Console upgrade: Pricing Control "This changes the default for N homes" read-only count.
import { describe, it, test, expect } from 'bun:test';
import { countHomes, fetchImpact, impactMessage, isPriceChange, parseDraft, priceSourceRef, type ImpactClient } from '../src/lib/pricingImpact';

test('price source refs follow the generator convention', () => {
  expect(priceSourceRef({ kind: 'material', key: 'lvp' })).toBe('material:lvp');
  expect(priceSourceRef({ kind: 'config', key: 'patio_door_price' })).toBe('config:patio_door_price');
});

test('countHomes counts distinct submissions', () => {
  expect(countHomes([{ submission_id: 'a' }, { submission_id: 'a' }, { submission_id: 'b' }, { submission_id: null }])).toBe(2);
  expect(countHomes(null)).toBe(0);
});

test('impactMessage wording', () => {
  expect(impactMessage(3)).toBe('This changes the default for 3 homes without a custom price.');
  expect(impactMessage(1)).toBe('This changes the default for 1 home without a custom price.');
  expect(impactMessage(0)).toContain('No saved quote');
  expect(impactMessage(null)).toContain('Checking');
});

test('fetchImpact is a read-only select excluding manual and removed lines', async () => {
  const calls: Array<[string, ...unknown[]]> = [];
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'neq']) q[m] = (...a: unknown[]) => { calls.push([m, ...a]); return q; };
  q.then = (res: (v: unknown) => unknown) => res({ data: [{ submission_id: 'x' }, { submission_id: 'y' }, { submission_id: 'x' }], error: null });
  const client = { from: (t: string) => { calls.push(['from', t]); return q; } } as unknown as ImpactClient;
  expect(await fetchImpact(client, { kind: 'material', key: 'tile' })).toBe(2);
  expect(calls).toEqual([
    ['from', 'quote_lines'], ['select', 'submission_id'], ['eq', 'price_source_ref', 'material:tile'],
    ['neq', 'pricing_mode', 'manual'], ['neq', 'status', 'removed'],
  ]);
  q.then = (res: (v: unknown) => unknown) => res({ data: null, error: { message: 'denied' } });
  expect(await fetchImpact(client, { kind: 'config', key: 'k' })).toBeNull();
});

describe('price cell drafts', () => {
  it('parses typed prices and rejects blanks, negatives and junk', () => {
    expect(parseDraft('12.5')).toBe(12.5);
    expect(parseDraft(' $1,250.00 ')).toBe(1250);
    expect(parseDraft('0')).toBe(0);
    expect(parseDraft('')).toBeNull();
    expect(parseDraft('-3')).toBeNull();
    expect(parseDraft('abc')).toBeNull();
    expect(parseDraft('Infinity')).toBeNull();
  });
  it('only treats a different, valid value as a change', () => {
    expect(isPriceChange(10, 10)).toBe(false);
    expect(isPriceChange(10, null)).toBe(false);
    expect(isPriceChange(10, 11)).toBe(true);
    expect(isPriceChange(null, 0)).toBe(true);
  });
});
