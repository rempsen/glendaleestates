// Runs a staff status action from the workflow machine: confirmation when the action asks for one, the write
// (applyStaffStatusEvent), the result toast, and — unchanged from StatusWorkflowControl — the admin-only QuickBooks
// sync when a quote becomes 'quoted' (staff are told an admin will sync it; spec §6.9).
import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useRole } from '@/hooks/useRole';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { applyStaffStatusEvent } from '@/lib/workflow/applyQuoteStatus';
import {
  statusLabel, type QuoteWorkflowContext, type StaffAction, type WorkflowTimestamps,
} from '@/lib/workflow/quoteStatusMachine';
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
  const [pending, setPending] = useState<StaffAction | null>(null);
  const [running, setRunning] = useState<StaffAction['event'] | null>(null);

  const execute = useCallback(async (action: StaffAction) => {
    if (!opts.submissionId || action.event === 'SEND_FOR_SIGNATURE') return;
    setRunning(action.event);
    try {
      const r = await applyStaffStatusEvent(supabase as never, {
        submissionId: opts.submissionId, currentStatus: opts.currentStatus, event: action.event,
        context: opts.context, timestamps: opts.timestamps, nowIso: new Date().toISOString(),
      });
      if (r.ok === false) {
        if (r.reason === 'conflict') { toast.warning(r.message); opts.onConflict?.(); }
        else toast.error('Could not change the status', { description: r.message });
        return;
      }
      const { status, ...timestamps } = r.patch;
      opts.onChanged({ status, timestamps, updatedAt: r.updatedAt });
      toast.success(`Status: ${statusLabel(status)}`);
      if (status === 'quoted') afterQuoted(opts.submissionId, isAdmin);
    } finally {
      setRunning(null);
    }
  }, [opts, isAdmin]);

  const run = useCallback((action: StaffAction) => {
    if (!action.allowed || running) return;
    if (action.event === 'SEND_FOR_SIGNATURE') { opts.onSendForSignature?.(); return; }
    if (action.confirm) { setPending(action); return; }
    void execute(action);
  }, [execute, running, opts]);

  const confirmDialog = (
    <AlertDialog open={!!pending} onOpenChange={(o) => { if (!o) setPending(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{pending?.label}</AlertDialogTitle>
          <AlertDialogDescription>{pending?.confirm}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => { const a = pending; setPending(null); if (a) void execute(a); }}>
            {pending?.label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { run, running, confirmDialog };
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
