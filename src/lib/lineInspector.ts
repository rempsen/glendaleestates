// Line inspector rules (console upgrade, migration 0019): custom price on / off / reason, and line navigation.
// Pure patches like lineEdits.ts; the inspector applies what these return through useQuoteLines (reducer + autosave).
// The only arithmetic is lineAmount (cents). The reason and the original price are STAFF-ONLY: buyer outputs, AI
// prompts and QuickBooks never read them (scripts/console-notes.test.ts).
import type { PricingMode, QuoteLine } from '@/lib/quoteLines';
import { lineAmount } from '@/lib/lineAmount';

export interface CustomPriceFields {
  price_override_reason?: string | null;
  original_amount?: number | null;
  original_unit_price?: number | null;
}

type Line = Pick<QuoteLine, 'status' | 'quantity' | 'unit_price' | 'amount' | 'pricing_mode' | 'price_source_ref'> & CustomPriceFields;

export type InspectorPatch = Partial<Pick<QuoteLine, 'amount' | 'unit_price' | 'pricing_mode'>> & CustomPriceFields;
export type InspectorResult = { ok: true; patch: InspectorPatch } | { ok: false; reason: string };

export const CUSTOM_PRICE_LABEL = 'Custom price';
export const CUSTOM_PRICE_REASON_MAX = 500;
export const REASON_REQUIRED = 'Add a short reason for the custom price (staff only, never printed).';

/** A line is a custom price while it carries a non-blank reason. */
export const isCustomPrice = (line: CustomPriceFields | null | undefined): boolean =>
  !!line?.price_override_reason && line.price_override_reason.trim() !== '';

/** Reason text → trimmed value, or the refusal. */
export function validateReason(reason: string | null | undefined): { ok: true; value: string } | { ok: false; reason: string } {
  const v = (reason ?? '').trim().replace(/\s+/g, ' ');
  if (!v) return { ok: false, reason: REASON_REQUIRED };
  if (v.length > CUSTOM_PRICE_REASON_MAX) return { ok: false, reason: `Keep the reason under ${CUSTOM_PRICE_REASON_MAX} characters.` };
  return { ok: true, value: v };
}

/** Why a line cannot take a custom price right now, or null. */
export function customPriceRefusal(line: Pick<QuoteLine, 'status'>): string | null {
  if (line.status === 'pending') return 'A pending line has no price yet — set it to Upgrade first.';
  if (line.status === 'included') return 'Included lines are $0 — set the line to Upgrade to charge a custom price.';
  if (line.status === 'removed') return 'This line was removed.';
  return null;
}

/**
 * Sets (or changes) a custom price: the new line amount in cents, unit price cleared so a later quantity edit cannot
 * overwrite it (lineAmount keeps a typed amount when the unit price is unknown), pricing_mode manual. The first time,
 * the current amount / unit price are kept as the original so the inspector shows them and Off restores them.
 */
export function customPriceOn(line: Line, amount: number | null | undefined, reason: string | null | undefined): InspectorResult {
  const refusal = customPriceRefusal(line);
  if (refusal) return { ok: false, reason: refusal };
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return { ok: false, reason: 'Enter the custom price.' };
  if (amount < 0) return { ok: false, reason: 'A custom price cannot be negative — use a credit line instead.' };
  const r = validateReason(reason);
  if (r.ok === false) return r;
  const already = isCustomPrice(line);
  return {
    ok: true,
    patch: {
      amount: lineAmount(null, null, amount),
      unit_price: null,
      pricing_mode: 'manual',
      price_override_reason: r.value,
      original_amount: already ? (line.original_amount ?? null) : (line.amount ?? null),
      original_unit_price: already ? (line.original_unit_price ?? null) : (line.unit_price ?? null),
    },
  };
}

/** The pricing mode a price_source_ref implies once a custom price is turned off. */
export function modeForSourceRef(ref: string | null | undefined): PricingMode {
  if (ref?.startsWith('material:')) return 'catalog';
  if (ref?.startsWith('config:')) return 'flat_rate';
  return 'manual';
}

/** Turns a custom price off: the original unit price / amount come back (qty × unit price via lineAmount). */
export function customPriceOff(line: Line): InspectorResult {
  if (!isCustomPrice(line)) return { ok: true, patch: {} };
  const unitPrice = line.original_unit_price ?? null;
  return {
    ok: true,
    patch: {
      unit_price: unitPrice,
      amount: line.status === 'pending' ? null : lineAmount(line.quantity, unitPrice, line.original_amount ?? null),
      pricing_mode: modeForSourceRef(line.price_source_ref),
      price_override_reason: null,
      original_amount: null,
      original_unit_price: null,
    },
  };
}

/** Edits the reason of an existing custom price (blank is refused: turn the custom price off instead). */
export function customPriceReasonEdit(line: Line, reason: string): InspectorResult {
  if (!isCustomPrice(line)) return { ok: false, reason: 'Turn on Custom price first.' };
  const r = validateReason(reason);
  if (r.ok === false) return r;
  return { ok: true, patch: r.value === line.price_override_reason ? {} : { price_override_reason: r.value } };
}

/** The original price to show beside a custom price: amount if known, else null ("Pending"). */
export const originalPrice = (line: CustomPriceFields): number | null =>
  typeof line.original_amount === 'number' && Number.isFinite(line.original_amount) ? line.original_amount : null;

/** Up / Down in the inspector: the previous / next line id in display order, or null at either end. */
export function neighbourLineId(ids: readonly string[], current: string | null, dir: -1 | 1): string | null {
  if (!ids.length) return null;
  const i = current ? ids.indexOf(current) : -1;
  if (i < 0) return dir === 1 ? ids[0] : ids[ids.length - 1];
  return ids[i + dir] ?? null;
}

/** Keeps the inspector on a line that still exists; null closes it (the line was removed or reloaded away). */
export function inspectedLineId(ids: readonly string[], current: string | null): string | null {
  return current && ids.includes(current) ? current : null;
}

/** True when a click on a line row should open the inspector (not a click inside one of its controls). */
export function isRowBackgroundTarget(tagName: string, role: string | null, insideControl: boolean): boolean {
  if (insideControl) return false;
  const t = tagName.toUpperCase();
  if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'LABEL'].includes(t)) return false;
  return !(role && ['combobox', 'button', 'checkbox', 'menuitem', 'option', 'link'].includes(role));
}
