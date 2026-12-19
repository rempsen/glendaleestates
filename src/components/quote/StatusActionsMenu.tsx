// Console header status menu: the chip shows where the quote is; the menu lists only the next steps the workflow
// machine allows from here, each disabled with its reason when a precondition fails.
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useStaffStatusAction, type StatusChanged } from '@/hooks/useStaffStatusAction';
import { allowedStaffActions, statusLabel, type QuoteWorkflowContext, type WorkflowTimestamps } from '@/lib/workflow/quoteStatusMachine';

export interface StatusActionsMenuProps {
  submissionId: string;
  status: string | null;
  timestamps: Partial<WorkflowTimestamps>;
  context: QuoteWorkflowContext;
  onChanged: (c: StatusChanged) => void;
  onConflict?: () => void;
  /** Defaults to scrolling to the Documents panel (#documents). */
  onSendForSignature?: () => void;
}

const scrollToDocuments = () => document.getElementById('documents')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

export function StatusActionsMenu(p: StatusActionsMenuProps) {
  const actions = allowedStaffActions(p.status, p.context);
  const { run, running, confirmDialog } = useStaffStatusAction({
    submissionId: p.submissionId, currentStatus: p.status, timestamps: p.timestamps, context: p.context,
    onChanged: p.onChanged, onConflict: p.onConflict, onSendForSignature: p.onSendForSignature ?? scrollToDocuments,
  });
  if (actions.length === 0) return null; // draft or an older status value: read-only
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={running !== null}>
            {running ? 'Updating…' : 'Next step'}<ChevronDown aria-hidden className="ml-1 h-3.5 w-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Now: {statusLabel(p.status)}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {actions.map((a) => (
            <DropdownMenuItem key={a.event} disabled={!a.allowed} onSelect={() => run(a)} className="flex-col items-start gap-0.5">
              <span>{a.label}</span>
              {a.reason && <span className="text-xs text-muted-foreground">{a.reason}</span>}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {confirmDialog}
    </>
  );
}
