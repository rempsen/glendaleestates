// Workflow guard context for one submission outside the console (Submissions page side panel): its stored quote_lines
// (fetchStoredLines, the paged reader) and the live GST rate, fed to quoteWorkflowContext — the same predicates the
// console uses. `reload` after an itemise / line edit elsewhere.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { fetchStoredLines } from '@/lib/submissionLinesLoader';
import { useDynamicPricing } from '@/hooks/useDynamicPricing';
import { quoteWorkflowContext, type QuoteWorkflowContext } from '@/lib/workflow/quoteStatusMachine';
import type { QuoteLine } from '@/lib/quoteLines';

export function useSubmissionWorkflowContext(submissionId: string | null): { context: QuoteWorkflowContext; reload: () => void } {
  const dyn = useDynamicPricing();
  const [state, setState] = useState<{ id: string | null; lines: QuoteLine[]; loading: boolean; error: string | null }>(
    { id: null, lines: [], loading: true, error: null },
  );
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!submissionId) return;
    let cancelled = false;
    setState({ id: submissionId, lines: [], loading: true, error: null });
    fetchStoredLines(supabase as never, [submissionId])
      .then((rows) => {
        if (!cancelled) setState({ id: submissionId, lines: rows.map((r) => ({ ...r, location: r.location ?? '' }) as QuoteLine), loading: false, error: null });
      })
      .catch((e) => {
        if (!cancelled) setState({ id: submissionId, lines: [], loading: false, error: e instanceof Error ? e.message : String(e) });
      });
    return () => { cancelled = true; };
  }, [submissionId, nonce]);

  const context = useMemo(() => quoteWorkflowContext({
    loading: state.loading || state.id !== submissionId || !dyn.loaded,
    error: state.error ?? (dyn.error ? String(dyn.error) : null),
    lines: state.lines,
    gstRate: dyn.loaded && !dyn.error ? dyn.gstRate : null,
  }), [state, submissionId, dyn.loaded, dyn.error, dyn.gstRate]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { context, reload };
}
