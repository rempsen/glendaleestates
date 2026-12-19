// Console upgrade: line inspector rules (custom price on / off / reason, navigation, row click targets).
import { test, expect, describe } from 'bun:test';
import {
  customPriceOn, customPriceOff, customPriceReasonEdit, customPriceRefusal, isCustomPrice, validateReason,
  modeForSourceRef, neighbourLineId, inspectedLineId, isRowBackgroundTarget, originalPrice, REASON_REQUIRED,
  CUSTOM_PRICE_REASON_MAX,
} from '../src/lib/lineInspector';

const line = (over: Record<string, unknown> = {}) => ({
  status: 'upgrade' as const, quantity: 44, unit_price: 9.6, amount: 422.4, pricing_mode: 'catalog' as const,
  price_source_ref: 'material:lvp', price_override_reason: null, original_amount: null, original_unit_price: null, ...over,
}) as Parameters<typeof customPriceOn>[0];

describe('customPriceOn', () => {
  test('needs a reason', () => {
    expect(customPriceOn(line(), 400, '')).toEqual({ ok: false, reason: REASON_REQUIRED });
    expect(customPriceOn(line(), 400, '   ').ok).toBe(false);
  });
  test('sets the amount in cents, clears the unit price, keeps the original price', () => {
    expect(customPriceOn(line(), 399.999, '  Builder  discount ')).toEqual({
      ok: true,
      patch: {
        amount: 400, unit_price: null, pricing_mode: 'manual', price_override_reason: 'Builder discount',
        original_amount: 422.4, original_unit_price: 9.6,
      },
    });
  });
  test('changing an existing custom price keeps the first original', () => {
    const custom = line({ amount: 400, unit_price: null, pricing_mode: 'manual', price_override_reason: 'x', original_amount: 422.4, original_unit_price: 9.6 });
    const r = customPriceOn(custom, 350, 'y');
    expect(r.ok && r.patch.original_amount).toBe(422.4);
    expect(r.ok && r.patch.original_unit_price).toBe(9.6);
    expect(r.ok && r.patch.amount).toBe(350);
  });
  test('refused on pending / included lines, without a number, or negative', () => {
    expect(customPriceOn(line({ status: 'pending', amount: null }), 100, 'r').ok).toBe(false);
    expect(customPriceOn(line({ status: 'included', amount: 0 }), 100, 'r').ok).toBe(false);
    expect(customPriceOn(line(), null, 'r').ok).toBe(false);
    expect(customPriceOn(line(), Number.NaN, 'r').ok).toBe(false);
    expect(customPriceOn(line(), -5, 'r').ok).toBe(false);
    expect(customPriceRefusal({ status: 'deferred' })).toBeNull();
  });
  test('reason length is bounded', () => {
    expect(validateReason('a'.repeat(CUSTOM_PRICE_REASON_MAX)).ok).toBe(true);
    expect(validateReason('a'.repeat(CUSTOM_PRICE_REASON_MAX + 1)).ok).toBe(false);
  });
});

describe('customPriceOff', () => {
  test('restores qty × original unit price and the mode implied by the source ref', () => {
    const custom = line({ amount: 400, unit_price: null, pricing_mode: 'manual', price_override_reason: 'x', original_amount: 422.4, original_unit_price: 9.6 });
    expect(customPriceOff(custom)).toEqual({
      ok: true,
      patch: { unit_price: 9.6, amount: 422.4, pricing_mode: 'catalog', price_override_reason: null, original_amount: null, original_unit_price: null },
    });
  });
  test('restores a typed original amount when there was no unit price', () => {
    const custom = line({ quantity: null, unit_price: null, amount: 50, price_source_ref: null, price_override_reason: 'x', original_amount: 80, original_unit_price: null });
    const r = customPriceOff(custom);
    expect(r.ok && r.patch.amount).toBe(80);
    expect(r.ok && r.patch.pricing_mode).toBe('manual');
  });
  test('no-op when not a custom price', () => {
    expect(customPriceOff(line())).toEqual({ ok: true, patch: {} });
  });
  test('modeForSourceRef', () => {
    expect(modeForSourceRef('material:tile')).toBe('catalog');
    expect(modeForSourceRef('config:patio_door_price')).toBe('flat_rate');
    expect(modeForSourceRef('override:stairCarpet')).toBe('manual');
    expect(modeForSourceRef(null)).toBe('manual');
  });
});

describe('reason edits and flags', () => {
  test('isCustomPrice needs a non-blank reason', () => {
    expect(isCustomPrice({ price_override_reason: 'x' })).toBe(true);
    expect(isCustomPrice({ price_override_reason: ' ' })).toBe(false);
    expect(isCustomPrice({})).toBe(false);
    expect(isCustomPrice(null)).toBe(false);
  });
  test('reason edit: blank refused, same text no-op, new text patched', () => {
    const custom = line({ price_override_reason: 'Old' });
    expect(customPriceReasonEdit(custom, '').ok).toBe(false);
    expect(customPriceReasonEdit(custom, ' Old ')).toEqual({ ok: true, patch: {} });
    expect(customPriceReasonEdit(custom, 'New')).toEqual({ ok: true, patch: { price_override_reason: 'New' } });
    expect(customPriceReasonEdit(line(), 'New').ok).toBe(false);
  });
  test('originalPrice', () => {
    expect(originalPrice({ original_amount: 12 })).toBe(12);
    expect(originalPrice({ original_amount: null })).toBeNull();
  });
});

describe('navigation', () => {
  const ids = ['a', 'b', 'c'];
  test('neighbourLineId moves and stops at the ends', () => {
    expect(neighbourLineId(ids, 'b', 1)).toBe('c');
    expect(neighbourLineId(ids, 'b', -1)).toBe('a');
    expect(neighbourLineId(ids, 'c', 1)).toBeNull();
    expect(neighbourLineId(ids, 'a', -1)).toBeNull();
    expect(neighbourLineId(ids, null, 1)).toBe('a');
    expect(neighbourLineId(ids, 'zz', -1)).toBe('c');
    expect(neighbourLineId([], 'a', 1)).toBeNull();
  });
  test('inspectedLineId closes when the line is gone', () => {
    expect(inspectedLineId(ids, 'b')).toBe('b');
    expect(inspectedLineId(ids, 'x')).toBeNull();
    expect(inspectedLineId(ids, null)).toBeNull();
  });
  test('row clicks inside controls do not open the inspector', () => {
    expect(isRowBackgroundTarget('LI', null, false)).toBe(true);
    expect(isRowBackgroundTarget('DIV', null, false)).toBe(true);
    expect(isRowBackgroundTarget('INPUT', null, false)).toBe(false);
    expect(isRowBackgroundTarget('button', null, false)).toBe(false);
    expect(isRowBackgroundTarget('SPAN', 'combobox', false)).toBe(false);
    expect(isRowBackgroundTarget('SPAN', null, true)).toBe(false);
  });
});
