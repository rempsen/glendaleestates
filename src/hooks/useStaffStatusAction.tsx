// Runs a staff status action from the workflow machine: the write (applyStaffStatusEvent), a result toast with Undo
// when the machine allows the way back (DESIGN.md: Undo, not confirm dialogs, for reversible moves), and — unchanged from StatusWorkflowControl — the admin-only QuickBooks
// sync when a quote becomes 'quoted' (staff are told an admin will sync it; spec §6.9).
import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useRole } from '@/hooks/useRole';
import { applyStaffStatusEvent } from '@/lib/workflow/applyQuoteStatus';
import {
  allowedStaffActions, statusLabel, type QuoteWorkflowContext, type StaffAction, type WorkflowTimestamps,
} from '@/lib/workflow/quoteStatusMachine';
import { normalizeQuoteStatus } from '@/lib/quoteStatus';
import type { QuoteStatus } from '@/lib/quoteStatus';

export interface StatusChanged {
  status: QuoteStatus;
  timestamps: Partial<WorkflowTimestamps>;
  /** The row's new updated_at (the update trigger bumps it): hand it back to page state. */
  updatedAt?: string;
}

export function useStaffStatusAction(opts: {
  submissionId: string | null;
  currentStatus: string | null | undefined;
  timestamps: Partial<WorkflowTimestamps>;
  context: QuoteWorkflowContext;
  onChanged: (c: StatusChanged) => void;
  /** Called on a stale status (someone else moved it): reload the row. */
  onConflict?: () => void;
  /** Send for signature does not write a status: the caller opens the Documents panel. */
  onSendForSignature?: () => void;
}) {
  const { isAdmin } = useRole();
  const [running, setRunning] = useState<StaffAction['event'] | null>(null);

  const execute = useCallback(async (action: StaffAction, fromStatus: string | null | undefined, timestamps: Partial<WorkflowTimestamps>) => {
    if (!opts.submissionId || action.event === 'SEND_FOR_SIGNATURE') return;
    const submissionId = opts.submissionId;
    setRunning(action.event);
    try {
      const r = await applyStaffStatusEvent(supabase as never, {
        submissionId, currentStatus: fromStatus, event: action.event,
        context: opts.context, timestamps, nowIso: new Date().toISOString(),
      });
      if (r.ok === false) {
        if (r.reason === 'conflict') { toast.warning(r.message); opts.onConflict?.(); }
        else toast.error('Could not change the status', { description: r.message });
        return;
      }
      const { status, ...stamped } = r.patch;
      opts.onChanged({ status, timestamps: stamped, updatedAt: r.updatedAt });
      // Undo = the machine's own step back to where the quote was, if it allows one.
      const prev = normalizeQuoteStatus(fromStatus);
      const back = allowedStaffActions(status, opts.context).find((a) => a.writesStatus && a.allowed && a.to === prev);
      const after = { ...timestamps, ...stamped };
      toast.success(`Status: ${statusLabel(status)}`, back ? {
        action: { label: 'Undo', onClick: () => { void execute(back, status, after); } },
      } : undefined);
      if (status === 'quoted') afterQuoted(submissionId, isAdmin);
    } finally {
      setRunning(null);
    }
  }, [opts, isAdmin]);

  const run = useCallback((action: StaffAction) => {
    if (!action.allowed || running) return;
    if (action.event === 'SEND_FOR_SIGNATURE') { opts.onSendForSignature?.(); return; }
    void execute(action, opts.currentStatus, opts.timestamps);
  }, [execute, running, opts]);

  return { run, running };
}

/** QuickBooks is admin-only: staff status changes never call qbo-sync-submission. */
function afterQuoted(submissionId: string, isAdmin: boolean) {
  if (!isAdmin) { toast.info('An admin will sync this quote to QuickBooks.'); return; }
  toast.info('Syncing to QuickBooks…');
  void supabase.functions.invoke('qbo-sync-submission', { body: { submission_id: submissionId } })
    .then(({ data, error: syncErr }) => {
      if (syncErr || (data as { error?: string })?.error) {
        const msg = syncErr?.message || (data as { error?: string })?.error || 'Unknown error';
        toast.error('QuickBooks sync failed', { description: msg });
      } else {
        const docNum = (data as { doc_number?: string })?.doc_number;
        toast.success('QuickBooks Estimate created', { description: docNum ? `Estimate #${docNum}` : undefined });
      }
    });
}
