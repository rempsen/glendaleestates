// Status chip for buyer_selections.status: the word carries the meaning (DESIGN.md), a small dot carries the tone.
import { cn } from '@/lib/utils';
import { statusDescription, statusLabel, statusTone, type StatusTone } from '@/lib/workflow/quoteStatusMachine';

const DOT: Record<StatusTone, string> = {
  neutral: 'bg-muted-foreground/50',
  info: 'bg-info',
  progress: 'bg-primary',
  waiting: 'bg-warning',
  done: 'bg-success',
  unknown: 'border border-muted-foreground bg-transparent',
};

export function QuoteStatusChip({ status, className }: { status: string | null | undefined; className?: string }) {
  const tone = statusTone(status);
  return (
    <span
      title={statusDescription(status)}
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-2 py-0.5 text-xs font-medium text-foreground',
        tone === 'unknown' && 'border-dashed text-muted-foreground',
        className,
      )}
    >
      <span aria-hidden className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT[tone])} />
      {statusLabel(status)}
    </span>
  );
}
