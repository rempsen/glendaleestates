// Stored quote_lines for the quotes list, read once per set of ids (fetchStoredLines, paged) and turned into list
// figures (listTotalsFromStored). The list's own buyer_selections query is untouched; this is a separate, later read.
import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { fetchStoredLines } from '@/lib/submissionLinesLoader';
import { listTotalsFromStored, type ListTotal } from '@/lib/quoteListTotals';

export function useQuoteListTotals(ids: readonly string[], enabled: boolean): {
  loading: boolean; error: string | null; totals: Record<string, ListTotal>;
} {
  const key = enabled ? ids.join(',') : '';
  const [state, setState] = useState<{ key: string; loading: boolean; error: string | null; totals: Record<string, ListTotal> }>(
    { key: '', loading: false, error: null, totals: {} },
  );
  useEffect(() => {
    if (!enabled || ids.length === 0) { setState({ key, loading: false, error: null, totals: {} }); return; }
    let cancelled = false;
    setState((p) => ({ ...p, loading: true, error: null }));
    fetchStoredLines(supabase as never, [...ids])
      .then((rows) => { if (!cancelled) setState({ key, loading: false, error: null, totals: listTotalsFromStored(ids, rows) }); })
      .catch((e) => { if (!cancelled) setState((p) => ({ ...p, key, loading: false, error: e instanceof Error ? e.message : String(e) })); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { loading: state.loading || state.key !== key, error: state.error, totals: state.totals };
}
