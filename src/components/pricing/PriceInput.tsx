// Pricing Control cell: a number field that saves on Enter or blur (not per keystroke), Esc reverts.
// With `impact`, the save first shows a read-only count of homes priced from this default
// ("This changes the default for N homes without a custom price.") and waits for a confirm.
// After a save, a toast offers Undo, which saves the previous value back. No pricing arithmetic here.
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import { fetchImpact, impactMessage, isPriceChange, parseDraft, type ImpactClient, type PriceSource } from '@/lib/pricingImpact';

interface Props {
  id?: string;
  value: number;
  /** Saves quietly; resolves true on success. */
  onCommit: (next: number) => Promise<boolean>;
  /** What the value is called in the toast, e.g. "Patio door price". */
  label: string;
  impact?: PriceSource;
  prefix?: string;
  suffix?: string;
  step?: string;
  max?: number;
  disabled?: boolean;
  className?: string;
}

const fmt = (n: number, prefix?: string, suffix?: string) => `${prefix ?? ''}${n}${suffix ?? ''}`;

export function PriceInput({ id, value, onCommit, label, impact, prefix, suffix, step = '0.01', max, disabled, className }: Props) {
  const [draft, setDraft] = useState(String(value));
  const [pending, setPending] = useState<{ next: number; count: number | null } | null>(null);
  const focused = useRef(false);

  useEffect(() => { if (!focused.current && !pending) setDraft(String(value)); }, [value, pending]);

  const save = async (prev: number, next: number) => {
    const ok = await onCommit(next);
    if (!ok) { setDraft(String(prev)); return; }
    toast.success(`${label} saved: ${fmt(next, prefix, suffix)}`, {
      action: {
        label: 'Undo',
        onClick: () => { void onCommit(prev).then((back) => back && toast(`${label} restored to ${fmt(prev, prefix, suffix)}`)); },
      },
    });
  };

  const commit = () => {
    const next = parseDraft(draft);
    if (next !== null && max !== undefined && next > max) { setDraft(String(value)); return; }
    if (!isPriceChange(value, next)) { setDraft(String(value)); return; }
    if (!impact) { void save(value, next); return; }
    setPending({ next, count: null });
    void fetchImpact(supabase as unknown as ImpactClient, impact).then((count) =>
      setPending((p) => (p && p.next === next ? { next, count } : p)));
  };

  // Radix fires onOpenChange(false) after the action's onClick; the ref makes the second call a no-op.
  const handled = useRef(false);
  useEffect(() => { if (pending) handled.current = false; }, [pending]);
  const close = (confirm: boolean) => {
    const p = pending;
    if (!p || handled.current) return;
    handled.current = true;
    setPending(null);
    if (confirm) void save(value, p.next);
    else setDraft(String(value));
  };

  return (
    <>
      <div className={cn('flex items-center gap-1.5', className)}>
        {prefix && <span className="text-sm text-muted-foreground" aria-hidden="true">{prefix}</span>}
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          min="0"
          max={max}
          step={step}
          value={draft}
          disabled={disabled}
          aria-label={id ? undefined : label}
          onFocus={() => { focused.current = true; }}
          onBlur={() => { focused.current = false; commit(); }}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
            if (e.key === 'Escape') { setDraft(String(value)); (e.target as HTMLInputElement).blur(); }
          }}
          className="h-8 w-28 text-right tabular-nums"
        />
        {suffix && <span className="text-sm text-muted-foreground" aria-hidden="true">{suffix}</span>}
      </div>
      <AlertDialog open={!!pending} onOpenChange={(o) => { if (!o) close(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change {label.toLowerCase()}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p className="tabular-nums text-foreground">
                  <span className="text-muted-foreground line-through">{fmt(value, prefix, suffix)}</span>
                  {' → '}
                  <span className="font-medium">{pending ? fmt(pending.next, prefix, suffix) : ''}</span>
                </p>
                <p>{impactMessage(pending?.count ?? null)}</p>
                <p className="text-xs">Lines with a custom price keep their price.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep {fmt(value, prefix, suffix)}</AlertDialogCancel>
            <AlertDialogAction onClick={() => close(true)}>Save new price</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
