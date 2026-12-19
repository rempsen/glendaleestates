// Pricing Control: how many homes a default-price change reaches (read-only count, shown before the save).
// A home counts when it has a live quote line priced from that default (price_source_ref `material:<key>` or
// `config:<key>`) that staff have not custom-priced (pricing_mode 'manual' covers inline overrides and Custom price).
// No arithmetic; scripts/pricing-impact.test.ts covers the pure parts and the request shape.

export type PriceSource = { kind: 'material'; key: string } | { kind: 'config'; key: string };

export const priceSourceRef = (s: PriceSource): string => `${s.kind}:${s.key}`;

/** Distinct submissions among the matching rows. */
export function countHomes(rows: ReadonlyArray<{ submission_id: string | null }> | null | undefined): number {
  return new Set((rows ?? []).map((r) => r.submission_id).filter((x): x is string => !!x)).size;
}

export function impactMessage(n: number | null): string {
  if (n === null) return 'Checking how many homes use this price…';
  if (n === 0) return 'No saved quote uses this default yet. New quotes will use the new price.';
  return `This changes the default for ${n} home${n === 1 ? '' : 's'} without a custom price.`;
}

interface Result { data: Array<{ submission_id: string | null }> | null; error: { message: string } | null }
export interface ImpactQuery extends PromiseLike<Result> {
  select(cols: string): ImpactQuery;
  eq(col: string, v: unknown): ImpactQuery;
  neq(col: string, v: unknown): ImpactQuery;
}
export interface ImpactClient { from(table: 'quote_lines'): ImpactQuery }

/** Read-only: SELECT submission_id … (never writes). Returns null when the count could not be read. */
export async function fetchImpact(client: ImpactClient, source: PriceSource): Promise<number | null> {
  const r = await client.from('quote_lines').select('submission_id')
    .eq('price_source_ref', priceSourceRef(source))
    .neq('pricing_mode', 'manual')
    .neq('status', 'removed');
  return r.error ? null : countHomes(r.data);
}

/** Parse a typed price/percent draft. Blank, NaN, infinite or negative → null (the cell reverts). */
export function parseDraft(text: string): number | null {
  const t = text.trim().replace(/^\$/, '').replace(/,/g, '');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** A commit only saves when the parsed draft differs from the stored value. */
export function isPriceChange(prev: number | null | undefined, next: number | null): next is number {
  return next !== null && next !== (prev ?? null);
}
