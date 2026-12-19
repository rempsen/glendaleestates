// Per-quote figure for the /admin/quotes list, from STORED quote_lines only (no generator, no pricing load):
// an itemised quote shows its pre-GST subtotal (sumQuoteLines; GST is shown separately elsewhere, DESIGN.md) and how
// many lines are still to be confirmed; a quote that is not itemised yet says so rather than show a partial number.
// Pure: rows in, display model out.
import { sumQuoteLines, type QuoteLine } from '@/lib/quoteLines';
import { isItemised } from '@shared/savedSubmissionLines';
import { formatMoney } from '@shared/lineRenderRows';
import { OPEN_LINE_STATUSES } from '@/lib/esignSend';

export type ListTotal =
  | { kind: 'priced'; subtotal: number; text: string; toConfirm: number }
  | { kind: 'not_itemised' };

type StoredRow = Pick<QuoteLine, 'source' | 'status' | 'amount' | 'section'> & { submission_id: string };

export const NOT_ITEMISED_TEXT = 'Not itemised';

export function listTotalsFromStored(ids: readonly string[], rows: readonly StoredRow[]): Record<string, ListTotal> {
  const by = new Map<string, StoredRow[]>();
  for (const r of rows) {
    if (!by.has(r.submission_id)) by.set(r.submission_id, []);
    by.get(r.submission_id)!.push(r);
  }
  const out: Record<string, ListTotal> = {};
  for (const id of ids) {
    const lines = by.get(id) ?? [];
    if (!isItemised(lines)) { out[id] = { kind: 'not_itemised' }; continue; }
    // Pre-GST: the subtotal does not depend on the rate, so no pricing load is needed.
    const { subtotal } = sumQuoteLines(lines as QuoteLine[], 0);
    const toConfirm = lines.filter((l) => l.status !== 'removed'
      && ((OPEN_LINE_STATUSES as readonly string[]).includes(l.status) || (l.status === 'upgrade' && l.amount == null))).length;
    out[id] = { kind: 'priced', subtotal, text: formatMoney(subtotal), toConfirm };
  }
  return out;
}
