// Line inspector (console upgrade): a non-modal right-side Sheet for one quote line. Opens from a row click or Enter on
// a focused row; Esc closes; ↑ / ↓ move to the previous / next line (when no field is being edited).
// Every edit is a patch from lineEdits.ts / lineInspector.ts applied through useQuoteLines (reducer + autosave), so the
// running total (footer here, rail / bottom bar on the page) updates live. Custom price needs a staff-only reason.
import { useEffect, useState, type KeyboardEvent } from 'react';
import { ChevronDown, ChevronUp, Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import type { LineStatus, LineUnit } from '@/lib/quoteLines';
import type { LinePatch, SaveState, StoredLine } from '@/lib/quoteLinesReducer';
import { clientNoteEdit, priceEditPatch, type EditResult } from '@/lib/lineEdits';
import {
  CUSTOM_PRICE_LABEL, CUSTOM_PRICE_REASON_MAX, customPriceOff, customPriceOn, customPriceReasonEdit, customPriceRefusal,
  isCustomPrice, originalPrice, type InspectorResult,
} from '@/lib/lineInspector';
import { SECTION_LABELS } from '@/lib/addLinePresets';
import { buildRunningTotalModel, formatMoney, PENDING_TEXT } from '@/components/quote/runningTotalModel';
import { UNIT_OPTIONS, parseNumber } from '@/components/quote/consoleCells';
import { EditableCell } from '@/components/quote/LineRow';
import { StatusSelect } from '@/components/quote/StatusSelect';
import { formatSavedAt } from '@/components/quote/RunningTotal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

export interface LineInspectorProps {
  line: StoredLine | null;
  /** 1-based position and count in display order, for "Line 3 of 18". */
  position: { index: number; count: number };
  allLines: StoredLine[];
  gstRate: number;
  saveState: SaveState;
  /** Itemise-first lock (status edits refused); null when editable. */
  lockedReason: string | null;
  onClose: () => void;
  onNavigate: (dir: -1 | 1) => void;
  onPatch: (id: string, patch: LinePatch) => void;
  onStatusChange: (line: StoredLine, to: LineStatus) => void;
}

const numText = (n: number | null | undefined) => (n == null ? '' : String(n));
const has = (n: number | null | undefined) => typeof n === 'number' && Number.isFinite(n);
const EDITABLE = 'input, textarea, select, [contenteditable="true"], [role="combobox"]';

function Field({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
      {hint}
    </div>
  );
}

function SaveText({ state }: { state: SaveState }) {
  if (state.status === 'saving') return <span>Saving…</span>;
  if (state.status === 'saved') return <span>Saved{state.at ? ` ${formatSavedAt(state.at)}` : ''}</span>;
  if (state.status === 'error') return <span className="text-destructive">Not saved — {state.error ?? 'retry from the total'}</span>;
  return null;
}

/** The Custom price block: off → a switch; turning it on asks for the new price and a reason before anything saves. */
function CustomPrice({ line, apply }: { line: StoredLine; apply: (r: InspectorResult) => boolean }) {
  const on = isCustomPrice(line);
  const [opening, setOpening] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const refusal = customPriceRefusal(line);
  const original = on ? originalPrice(line) : (line.amount ?? null);

  const start = () => {
    if (refusal) { toast.error(refusal); return; }
    setAmount(numText(line.amount));
    setReason('');
    setError(null);
    setOpening(true);
  };
  const confirm = () => {
    const n = parseNumber(amount);
    const r = customPriceOn(line, n ?? null, reason);
    if (r.ok === false) { setError(r.reason); return; }
    if (apply(r)) setOpening(false);
  };

  return (
    <div className={cn('rounded-lg border p-3', on || opening ? 'border-primary/40 bg-primary/[0.04]' : 'border-border')}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <Label htmlFor="inspector-custom-price" className="text-sm font-medium">{CUSTOM_PRICE_LABEL}</Label>
          <p className="text-xs text-muted-foreground">Overrides the price list for this home only.</p>
        </div>
        <Switch
          id="inspector-custom-price"
          checked={on || opening}
          onCheckedChange={(c) => {
            if (c) start();
            else if (opening) setOpening(false);
            else apply(customPriceOff(line));
          }}
        />
      </div>

      {(on || opening) && (
        <div className="mt-3 grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Price list">
              <p className="flex h-9 items-center justify-end rounded-md bg-muted/60 px-3 text-sm tabular-nums text-muted-foreground line-through decoration-muted-foreground/60">
                {original == null ? PENDING_TEXT : formatMoney(original)}
              </p>
            </Field>
            {opening ? (
              <Field label="Custom price" htmlFor="inspector-custom-amount">
                <Input
                  id="inspector-custom-amount" autoFocus inputMode="decimal" value={amount} className="h-9 text-right tabular-nums"
                  onChange={(e) => { setAmount(e.target.value); setError(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); confirm(); } }}
                />
              </Field>
            ) : (
              <Field label="Custom price">
                <EditableCell
                  key={`amt-${line.amount}`} value={numText(line.amount)} ariaLabel="Custom price" numeric className="font-medium"
                  onCommit={(d) => { const n = parseNumber(d); if (n == null) return false; return apply(customPriceOn(line, n, line.price_override_reason)); }}
                />
              </Field>
            )}
          </div>
          <Field
            label="Reason (staff only, never printed)" htmlFor={opening ? 'inspector-custom-reason' : undefined}
            hint={error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
          >
            {opening ? (
              <Textarea
                id="inspector-custom-reason" rows={2} maxLength={CUSTOM_PRICE_REASON_MAX} value={reason}
                placeholder="e.g. Matched builder's quote from March"
                onChange={(e) => { setReason(e.target.value); setError(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); confirm(); } }}
              />
            ) : (
              <EditableCell
                multiline value={line.price_override_reason ?? ''} ariaLabel="Custom price reason"
                onCommit={(d) => apply(customPriceReasonEdit(line, d))}
              />
            )}
          </Field>
          {opening && (
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setOpening(false)}>Cancel</Button>
              <Button type="button" size="sm" onClick={confirm}>Set custom price</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function LineInspector({
  line, position, allLines, gstRate, saveState, lockedReason, onClose, onNavigate, onPatch, onStatusChange,
}: LineInspectorProps) {
  // Keep the last line on screen while the sheet animates closed.
  const [shown, setShown] = useState<StoredLine | null>(line);
  useEffect(() => { if (line) setShown(line); }, [line]);
  const l = line ?? shown;

  const total = buildRunningTotalModel(allLines, gstRate, { buyerView: false }).rows.at(-1)?.amountText ?? '';

  const apply = (r: EditResult | InspectorResult): boolean => {
    if (!l) return false;
    if (r.ok === false) { toast.error(r.reason); return false; }
    if (Object.keys(r.patch).length) onPatch(l.id, r.patch as LinePatch);
    return true;
  };
  const text = (key: 'location' | 'label' | 'product_name' | 'product_colour', required = false) => (draft: string) => {
    if (!l) return false;
    const v = draft.trim();
    if (required && !v) return false;
    onPatch(l.id, { [key]: key === 'location' || key === 'label' ? v : v || null } as LinePatch);
  };
  const priceEdit = (field: 'quantity' | 'unit_price' | 'amount') => (draft: string) => {
    if (!l) return false;
    const n = parseNumber(draft);
    if (n === undefined) return false;
    return apply(priceEditPatch(l, { [field]: n } as { quantity: number | null }));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as HTMLElement).closest(EDITABLE)) return; // ↑ / ↓ belong to the field being edited
    e.preventDefault();
    onNavigate(e.key === 'ArrowUp' ? -1 : 1);
  };

  const included = l?.status === 'included';
  const pending = l?.status === 'pending';
  const custom = isCustomPrice(l);
  const computed = !!l && has(l.quantity) && has(l.unit_price);

  return (
    <Sheet open={!!line} onOpenChange={(o) => { if (!o) onClose(); }} modal={false}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 border-l p-0 shadow-sm sm:max-w-[26rem]"
        onKeyDown={onKeyDown}
        // Non-modal inspector: clicking rows, toasts or the page keeps it open; Esc or Close dismisses it.
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => {
          // First Esc inside a field reverts that field (EditableCell); the next one closes the inspector.
          if ((document.activeElement as HTMLElement | null)?.closest?.(EDITABLE)) e.preventDefault();
        }}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {l && (
          <>
            <SheetHeader className="space-y-1 border-b border-border px-5 pb-3 pt-4 text-left">
              <div className="flex items-center gap-1 pr-8 text-xs text-muted-foreground">
                <span>{SECTION_LABELS[l.section]}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Line {position.index} of {position.count}</span>
                <div className="ml-auto flex">
                  <Button
                    type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Previous line (↑)"
                    disabled={position.index <= 1} onClick={() => onNavigate(-1)}
                  ><ChevronUp className="h-4 w-4" /></Button>
                  <Button
                    type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Next line (↓)"
                    disabled={position.index >= position.count} onClick={() => onNavigate(1)}
                  ><ChevronDown className="h-4 w-4" /></Button>
                </div>
              </div>
              <SheetTitle className="text-base font-semibold leading-snug">
                {l.location ? <span className="text-muted-foreground">{l.location} · </span> : null}{l.label}
              </SheetTitle>
              <SheetDescription className="flex items-center gap-2 text-xs">
                {custom && (
                  <span className="rounded border border-primary/40 px-1.5 py-px font-medium text-primary">{CUSTOM_PRICE_LABEL}</span>
                )}
                <span>Changes save as you go.</span>
              </SheetDescription>
            </SheetHeader>

            <div key={l.id} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-4">
              <section aria-label="Selection" className="grid gap-3">
                <Field label="Item"><EditableCell value={l.label} onCommit={text('label', true)} ariaLabel="Item" className="font-medium" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Product"><EditableCell value={l.product_name ?? ''} onCommit={text('product_name')} ariaLabel="Product" placeholder="Product" /></Field>
                  <Field label="Colour / option"><EditableCell value={l.product_colour ?? ''} onCommit={text('product_colour')} ariaLabel="Colour" placeholder="Colour" /></Field>
                </div>
                <Field label="Location"><EditableCell value={l.location} onCommit={text('location')} ariaLabel="Location" placeholder="Location" /></Field>
              </section>

              <section aria-label="Price" className="grid gap-3">
                <div className="grid grid-cols-[5rem_6rem_1fr] gap-3">
                  <Field label="Qty">
                    <EditableCell value={numText(l.quantity)} onCommit={priceEdit('quantity')} ariaLabel="Quantity" numeric disabled={included} />
                  </Field>
                  <Field label="Unit">
                    <Select value={l.unit} onValueChange={(v) => onPatch(l.id, { unit: v as LineUnit })} disabled={included}>
                      <SelectTrigger data-console-cell aria-label="Unit" className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>{UNIT_OPTIONS.map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="Unit price">
                    <EditableCell
                      value={numText(l.unit_price)} onCommit={priceEdit('unit_price')} ariaLabel="Unit price" numeric
                      placeholder={custom ? '—' : undefined} disabled={included || custom}
                    />
                  </Field>
                </div>
                <div className="flex items-baseline justify-between border-t border-border pt-3">
                  <span className="text-xs font-medium text-muted-foreground">Amount</span>
                  {computed || included || pending || custom ? (
                    <span className="text-lg font-semibold tabular-nums" aria-label="Amount">
                      {included ? 'Included' : pending || l.amount == null ? PENDING_TEXT : formatMoney(l.amount)}
                    </span>
                  ) : (
                    <EditableCell
                      value={numText(l.amount)} onCommit={priceEdit('amount')} ariaLabel="Amount" placeholder={PENDING_TEXT}
                      numeric className="w-36 font-semibold"
                    />
                  )}
                </div>
                <Field label="Status" hint={lockedReason ? <p className="text-xs text-muted-foreground">{lockedReason}</p> : null}>
                  <StatusSelect value={l.status} onChange={(to) => onStatusChange(l, to)} disabled={!!lockedReason} />
                </Field>
                <CustomPrice key={`${l.id}-${custom}`} line={l} apply={apply} />
              </section>

              <section aria-label="Notes" className="grid gap-4">
                <Field
                  label="Text the buyer sees"
                  hint={<p className="inline-flex items-center gap-1 text-xs text-primary"><Eye className="h-3.5 w-3.5" aria-hidden="true" />Visible to buyer — prints on the quote</p>}
                >
                  <EditableCell multiline value={l.client_note ?? ''} onCommit={(d) => apply(clientNoteEdit(l, d))} ariaLabel="Text the buyer sees" />
                </Field>
                <Field
                  label="Internal note"
                  hint={<p className="inline-flex items-center gap-1 text-xs text-muted-foreground"><EyeOff className="h-3.5 w-3.5" aria-hidden="true" />Staff only — never printed</p>}
                >
                  <EditableCell
                    multiline value={l.internal_note ?? ''} ariaLabel="Internal note"
                    onCommit={(d) => { onPatch(l.id, { internal_note: d.trim() || null }); }}
                  />
                </Field>
              </section>
            </div>

            <footer className="flex items-center justify-between border-t border-border bg-muted/40 px-5 py-3 text-xs text-muted-foreground" aria-live="polite">
              <SaveText state={saveState} />
              <span className="ml-auto">
                Quote total <span className="ml-1 text-sm font-semibold tabular-nums text-foreground">{total}</span>
              </span>
            </footer>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
