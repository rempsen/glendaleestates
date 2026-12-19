// buyer_selections.status: the one list of real values, shared by the console (src/lib/quoteStatus.ts re-exports it,
// src/lib/workflow/quoteStatusMachine.ts models the transitions) and the edge functions (esign/documents.ts orders
// the e-sign webhook's forward-only advance by it). ZERO imports: safe for Deno and Vite alike.
//
// Values are the exact strings stored in the column; never rename them. The original CHECK (2026-01-06) allowed
// draft / submitted / reviewed / completed and the app has written 'quoted' since 2026-01-21 (the QBO trigger fires on
// it). A NULL / empty status reads as 'submitted' (the column default; every renderer prints `status || 'submitted'`).
// Anything else (e.g. 'in_review', 'cancelled' from old filters or hand edits) is a legacy value: shown read-only.

/** In workflow order. */
export const QUOTE_STATUSES = ['draft', 'submitted', 'reviewed', 'quoted', 'completed'] as const;
export type QuoteStatus = typeof QUOTE_STATUSES[number];

/** What a NULL / blank status means. */
export const DEFAULT_QUOTE_STATUS: QuoteStatus = 'submitted';

export const isQuoteStatus = (v: unknown): v is QuoteStatus =>
  typeof v === 'string' && (QUOTE_STATUSES as readonly string[]).includes(v);

/** The stored value as a known status (blank → 'submitted'), or null for a legacy / unknown value. */
export function normalizeQuoteStatus(raw: string | null | undefined): QuoteStatus | null {
  const v = (raw ?? '').trim();
  if (!v) return DEFAULT_QUOTE_STATUS;
  return isQuoteStatus(v) ? v : null;
}

/** Position in the workflow (blank counts as 'submitted'); -1 for an unknown value. */
export function quoteStatusRank(raw: string | null | undefined): number {
  const s = normalizeQuoteStatus(raw);
  return s === null ? -1 : QUOTE_STATUSES.indexOf(s);
}
