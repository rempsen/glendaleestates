// /admin/quotes list helpers: figures from stored lines only, and keyboard movement.
import { test, expect, describe } from 'bun:test';
import { listTotalsFromStored } from '../src/lib/quoteListTotals';
import { listKeyFor, moveListIndex } from '../src/lib/listKeyboard';

const row = (submission_id: string, o: Record<string, unknown> = {}) =>
  ({ submission_id, source: 'wizard', status: 'upgrade', amount: 100, section: 'flooring', ...o }) as never;

describe('listTotalsFromStored', () => {
  test('itemised: pre-GST subtotal of counted lines, removed ignored, open lines counted', () => {
    const t = listTotalsFromStored(['a'], [
      row('a', { amount: 1200.5 }), row('a', { amount: 300, section: 'window_coverings' }),
      row('a', { status: 'removed', amount: 999 }), row('a', { status: 'included', amount: 0 }),
      row('a', { status: 'pending', amount: null }), row('a', { status: 'under_review', amount: null }),
      row('a', { status: 'upgrade', amount: null }), row('a', { status: 'deferred', amount: null }),
      row('a', { status: 'removed', amount: null }),
    ]);
    expect(t.a).toEqual({ kind: 'priced', subtotal: 1500.5, text: '$1,500.50', toConfirm: 3 });
  });
  test('not itemised (no lines, or only office / buyer-request lines) says so', () => {
    const t = listTotalsFromStored(['a', 'b'], [row('b', { source: 'office' })]);
    expect(t).toEqual({ a: { kind: 'not_itemised' }, b: { kind: 'not_itemised' } });
  });
  test('a migration set counts as itemised; lines of other ids are ignored', () => {
    const t = listTotalsFromStored(['a'], [row('a', { source: 'migration', amount: 10 }), row('z', { amount: 5 })]);
    expect(t).toEqual({ a: { kind: 'priced', subtotal: 10, text: '$10.00', toConfirm: 0 } });
  });
});

describe('list keyboard', () => {
  test('keys', () => {
    expect(listKeyFor('j', false)).toBe('next');
    expect(listKeyFor('k', false)).toBe('prev');
    expect(listKeyFor('j', true)).toBeNull();
    expect(listKeyFor('ArrowDown', true)).toBe('next');
    expect(listKeyFor('ArrowUp', true)).toBe('prev');
    expect(listKeyFor('Home', false)).toBe('first');
    expect(listKeyFor('End', true)).toBeNull();
    expect(listKeyFor('x', false)).toBeNull();
  });
  test('movement clamps and starts from nothing selected', () => {
    expect(moveListIndex(-1, 'next', 3)).toBe(0);
    expect(moveListIndex(-1, 'prev', 3)).toBe(0);
    expect(moveListIndex(2, 'next', 3)).toBe(2);
    expect(moveListIndex(0, 'prev', 3)).toBe(0);
    expect(moveListIndex(1, 'last', 3)).toBe(2);
    expect(moveListIndex(9, 'prev', 3)).toBe(1);
    expect(moveListIndex(0, 'next', 0)).toBe(-1);
  });
});
