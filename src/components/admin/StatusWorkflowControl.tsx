// Submissions page status control. What it offers comes from the workflow machine (src/lib/workflow/
// quoteStatusMachine.ts): only the next steps the status allows, disabled with the reason when a precondition fails
// (lines loading, not itemised, unpriced / pending lines). The write is applyStaffStatusEvent (same columns as before).
import { useNavigate } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { QuoteStatusChip } from '@/components/quote/QuoteStatusChip';
import { useStaffStatusAction } from '@/hooks/useStaffStatusAction';
import { useSubmissionWorkflowContext } from '@/hooks/useSubmissionWorkflowContext';
import { normalizeQuoteStatus, quoteStatusRank } from '@/lib/quoteStatus';
import { allowedStaffActions, QUOTE_STATUS_OPTIONS, statusDescription } from '@/lib/workflow/quoteStatusMachine';
import { cn } from '@/lib/utils';

interface StatusTimestamps {
  reviewed_at: string | null;
  quoted_at: string | null;
  completed_at: string | null;
}

interface StatusWorkflowControlProps {
  submissionId: string;
  currentStatus: string;
  timestamps: StatusTimestamps;
  createdAt: string;
  /** `updatedAt`: the row's new `updated_at` (the update trigger bumps it), so the caller's optimistic checks stay current. */
  onStatusChange: (newStatus: string, timestamps: Partial<StatusTimestamps>, updatedAt?: string) => void;
  /** Someone else changed the status since this page loaded: reload the row. */
  onConflict?: () => void;
}

/** The milestones shown on the timeline (draft is before the workflow starts). */
const STEPS = QUOTE_STATUS_OPTIONS.filter((o) => o.value !== 'draft');

const fmt = (ts: string | null | undefined) => (ts ? format(parseISO(ts), 'MMM d, yyyy h:mm a') : null);

export function StatusWorkflowControl({ submissionId, currentStatus, timestamps, createdAt, onStatusChange, onConflict }: StatusWorkflowControlProps) {
  const navigate = useNavigate();
  const { context } = useSubmissionWorkflowContext(submissionId);
  const actions = allowedStaffActions(currentStatus, context);
  const { run, running } = useStaffStatusAction({
    submissionId, currentStatus, timestamps, context,
    onChanged: (c) => onStatusChange(c.status, c.timestamps, c.updatedAt),
    onConflict,
    onSendForSignature: () => navigate(`/admin/quotes/${submissionId}#documents`),
  });

  const known = normalizeQuoteStatus(currentStatus) !== null;
  const rank = quoteStatusRank(currentStatus);
  const when: Record<string, string | null> = {
    submitted: createdAt, reviewed: timestamps.reviewed_at, quoted: timestamps.quoted_at, completed: timestamps.completed_at,
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <QuoteStatusChip status={currentStatus} />
        <span className="text-xs text-muted-foreground">{statusDescription(currentStatus)}</span>
      </div>

      {/* Timeline: milestones reached and when. Read-only; the actions below are the only way to move. */}
      <TooltipProvider>
        <ol className="flex flex-wrap items-center gap-1 text-xs" aria-label="Status timeline">
          {STEPS.map((s, i) => {
            const stepRank = quoteStatusRank(s.value);
            const reached = known && stepRank <= rank;
            const current = known && stepRank === rank;
            return (
              <li key={s.value} className="flex items-center gap-1">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      tabIndex={0}
                      aria-current={current ? 'step' : undefined}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium',
                        current ? 'bg-primary text-primary-foreground' : reached ? 'bg-muted text-foreground' : 'text-muted-foreground',
                      )}
                    >
                      {reached && !current && <Check aria-hidden className="h-3 w-3" />}
                      {s.label}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">
                    <p className="font-medium">{s.label}</p>
                    <p className="text-xs text-muted-foreground">{statusDescription(s.value)}</p>
                    {fmt(when[s.value]) && <p className="mt-1 text-xs tabular-nums">{fmt(when[s.value])}</p>}
                  </TooltipContent>
                </Tooltip>
                {i < STEPS.length - 1 && <span aria-hidden className={cn('h-px w-4', reached && stepRank < rank ? 'bg-primary' : 'bg-border')} />}
              </li>
            );
          })}
        </ol>
      </TooltipProvider>

      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        {STEPS.filter((s) => when[s.value]).map((s) => (
          <div key={s.value} className="rounded bg-muted/30 p-2">
            <dt className="text-muted-foreground">{s.label}</dt>
            <dd className="font-medium tabular-nums">{fmt(when[s.value])}</dd>
          </div>
        ))}
      </dl>

      {!known ? (
        <p className="text-sm text-muted-foreground">This quote has an older status value. Its status can’t be changed here.</p>
      ) : actions.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing to do yet — the buyer hasn’t submitted these selections.</p>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {actions.map((a) => (
              <Button
                key={a.event}
                size="sm"
                variant={a.event === 'REOPEN' ? 'ghost' : a.allowed && a.writesStatus ? 'default' : 'outline'}
                disabled={!a.allowed || running !== null}
                title={a.reason ?? undefined}
                onClick={() => run(a)}
              >
                {running === a.event && <Loader2 aria-hidden className="mr-1.5 h-4 w-4 animate-spin" />}
                {a.label}
              </Button>
            ))}
          </div>
          {actions.some((a) => !a.allowed) && (
            <p className="text-xs text-muted-foreground">{actions.find((a) => !a.allowed)?.reason}</p>
          )}
        </div>
      )}
    </div>
  );
}
