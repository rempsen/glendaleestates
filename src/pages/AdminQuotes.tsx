import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { Search } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { AdminLayout } from '@/components/AdminLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { QuoteStatusChip } from '@/components/quote/QuoteStatusChip';
import { toast } from 'sonner';
import { firstQuoteFor, pushRecent, rankQuotes, readRecents, type QuoteRow } from '@/lib/quoteSearch';
import { normalizeQuoteStatus } from '@/lib/quoteStatus';
import { QUOTE_STATUS_OPTIONS } from '@/lib/workflow/quoteStatusMachine';
import { useQuoteListTotals } from '@/hooks/useQuoteListTotals';
import { lineTotalsGate } from '@/lib/lineTotalsGate';
import { NOT_ITEMISED_TEXT, type ListTotal } from '@/lib/quoteListTotals';
import { listKeyFor, moveListIndex } from '@/lib/listKeyboard';
import { cn } from '@/lib/utils';

const store = () => (typeof window === 'undefined' ? null : window.localStorage);

/** Filter value for a row: its known status (blank → submitted), or 'other' for an older value. */
const statusKey = (raw: string | null | undefined) => normalizeQuoteStatus(raw) ?? 'other';

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

export default function AdminQuotes() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<QuoteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<string>('all');
  const [recents, setRecents] = useState<string[]>(() => readRecents(store()));
  const [active, setActive] = useState(-1);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from('buyer_selections')
        .select('id, unit_number, first_name, last_name, email, status, updated_at')
        .order('updated_at', { ascending: false });
      if (cancelled) return;
      if (error) toast.error('Failed to load quotes', { description: error.message });
      setRows((data || []) as QuoteRow[]);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  // Debounce typing so ranking runs at most every 150 ms.
  useEffect(() => {
    const t = setTimeout(() => setQuery(input), 150);
    return () => clearTimeout(t);
  }, [input]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(statusKey(r.status), (m.get(statusKey(r.status)) ?? 0) + 1);
    return m;
  }, [rows]);
  const filters = useMemo(() => [
    { value: 'all', label: 'All', count: rows.length },
    ...QUOTE_STATUS_OPTIONS.map((o) => ({ ...o, count: counts.get(o.value) ?? 0 })),
    ...(counts.get('other') ? [{ value: 'other', label: 'Other', count: counts.get('other') ?? 0 }] : []),
  ], [rows.length, counts]);

  const filtered = useMemo(
    () => (status === 'all' ? rows : rows.filter((r) => statusKey(r.status) === status)),
    [rows, status],
  );
  const results = useMemo(() => rankQuotes(filtered, query, recents), [filtered, query, recents]);
  const recentRows = useMemo(() => {
    const byId = new Map(rows.map((r) => [r.id, r] as const));
    return recents.map((id) => byId.get(id)).filter((r): r is QuoteRow => !!r);
  }, [rows, recents]);

  // Figures come from stored quote_lines in a second read, after the list has rendered.
  const ids = useMemo(() => rows.map((r) => r.id), [rows]);
  const totals = useQuoteListTotals(ids, !loading);
  const totalsGate = lineTotalsGate(totals);

  // A new result set starts with nothing selected (Enter in the search box then opens the first match, as before).
  useEffect(() => { setActive(-1); }, [query, status]);
  useEffect(() => {
    if (active >= 0) rowRefs.current[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const open = useCallback((id: string) => {
    setRecents(pushRecent(store(), id));
    navigate(`/admin/quotes/${id}`);
  }, [navigate]);

  // j / k / arrows / Home / End move the selection; Enter opens it. In the search box only the arrows move.
  const onListKey = useCallback((e: KeyboardEvent | React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return false;
    const typing = isTyping(e.target);
    const move = listKeyFor(e.key, typing);
    if (move) {
      e.preventDefault();
      setActive((i) => moveListIndex(i, move, results.length));
      return true;
    }
    if (e.key === 'Enter' && !typing && active >= 0 && results[active]) {
      e.preventDefault();
      open(results[active].id);
      return true;
    }
    return false;
  }, [results, active, open]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (isTyping(e.target) || (e.target instanceof HTMLElement && e.target.closest('[role="dialog"],[role="menu"]'))) return;
      // Buttons and links handle their own Enter.
      if (e.key === 'Enter' && e.target instanceof HTMLElement && e.target.closest('button,a')) return;
      onListKey(e);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onListKey]);

  const searching = query.trim().length > 0;
  const statusLabelFor = filters.find((f) => f.value === status)?.label ?? status;

  return (
    <AdminLayout>
      <div className="space-y-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Quotes</h1>
          <p className="text-sm text-muted-foreground">
            Search by unit number, buyer last name or email. <span className="hidden md:inline">Move with ↑ ↓ (or j / k) and press Enter to open.</span>
          </p>
        </div>

        <div className="relative">
          <Search aria-hidden className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            type="search"
            aria-label="Search quotes"
            aria-controls="quotes-table"
            className="h-10 pl-9"
            placeholder="Unit, last name or email"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (onListKey(e)) return;
              if (e.key === 'Escape' && input) { e.preventDefault(); setInput(''); setQuery(''); return; }
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (loading) return;
              if (active >= 0 && results[active]) { open(results[active].id); return; }
              setQuery(input); // flush the debounce so the list matches
              const first = firstQuoteFor(filtered, input, recents);
              if (first) open(first.id);
            }}
          />
        </div>

        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <Button
              key={f.value}
              size="sm"
              aria-pressed={status === f.value}
              variant={status === f.value ? 'default' : 'outline'}
              onClick={() => setStatus(f.value)}
              className="h-8 gap-1.5 px-3"
            >
              {f.label}
              <span className={cn('tabular-nums text-xs', status === f.value ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                {loading ? '' : f.count}
              </span>
            </Button>
          ))}
        </div>

        {!searching && recentRows.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xs font-medium text-muted-foreground">Recent</h2>
            {recentRows.map((r) => (
              <Button key={r.id} size="sm" variant="secondary" className="h-7 px-2.5 text-xs" onClick={() => open(r.id)}>
                {r.unit_number} · {r.last_name}
              </Button>
            ))}
          </div>
        )}

        {totals.error && (
          <p role="status" className="text-xs text-muted-foreground">Upgrade figures could not be loaded ({totals.error}). The list still works.</p>
        )}

        <div className="rounded-md border border-border bg-card">
          <table id="quotes-table" className="w-full border-separate border-spacing-0 text-sm" aria-busy={loading}>
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <Th className="w-20">Unit</Th>
                <Th>Buyer</Th>
                <Th className="hidden md:table-cell">Email</Th>
                <Th className="w-32">Status</Th>
                <Th className="w-44 text-right" title="Counted upgrades before GST, from the quote lines">Upgrades</Th>
                <Th className="hidden w-28 text-right sm:table-cell">Updated</Th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 8 }, (_, i) => (
                  <tr key={i} aria-hidden>
                    <Td><Skeleton className="h-4 w-10" /></Td>
                    <Td><Skeleton className="h-4 w-40" /></Td>
                    <Td className="hidden md:table-cell"><Skeleton className="h-4 w-48" /></Td>
                    <Td><Skeleton className="h-5 w-20 rounded-full" /></Td>
                    <Td><Skeleton className="ml-auto h-4 w-20" /></Td>
                    <Td className="hidden sm:table-cell"><Skeleton className="ml-auto h-4 w-20" /></Td>
                  </tr>
                ))
              ) : results.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-sm text-muted-foreground">
                    {rows.length === 0
                      ? 'No quotes yet — they appear here when a buyer submits selections.'
                      : searching
                        ? `No ${status === 'all' ? '' : `${statusLabelFor.toLowerCase()} `}quotes match “${query.trim()}”. Try a unit number or a last name.`
                        : `No ${statusLabelFor.toLowerCase()} quotes. Choose All to see every quote.`}
                  </td>
                </tr>
              ) : (
                results.map((r, i) => (
                  <tr
                    key={r.id}
                    ref={(el) => { rowRefs.current[i] = el; }}
                    data-selected={i === active || undefined}
                    onClick={() => open(r.id)}
                    className={cn(
                      'group h-9 cursor-pointer transition-colors duration-150',
                      i === active ? 'bg-muted' : 'hover:bg-muted/50',
                    )}
                  >
                    <Td className="font-medium tabular-nums">
                      {/* The row is clickable; this button is the keyboard / screen-reader way in. */}
                      <button
                        type="button"
                        className="rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={`Open unit ${r.unit_number}, ${r.first_name} ${r.last_name}`}
                        onClick={(e) => { e.stopPropagation(); open(r.id); }}
                        onFocus={() => setActive(i)}
                      >
                        {r.unit_number}
                      </button>
                    </Td>
                    <Td className="max-w-0 truncate">{r.first_name} {r.last_name}</Td>
                    <Td className="hidden max-w-0 truncate text-muted-foreground md:table-cell">{r.email}</Td>
                    <Td><QuoteStatusChip status={r.status} /></Td>
                    <Td className="text-right tabular-nums"><TotalCell gate={totalsGate.state} total={totals.totals[r.id]} /></Td>
                    <Td className="hidden text-right tabular-nums text-muted-foreground sm:table-cell">
                      {format(new Date(r.updated_at), 'MMM d, yyyy')}
                    </Td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!loading && results.length > 0 && (
          <p className="text-xs text-muted-foreground tabular-nums">
            {results.length} of {rows.length} quotes · Upgrades are before GST
          </p>
        )}
      </div>
    </AdminLayout>
  );
}

function Th({ className, children, title }: { className?: string; children: React.ReactNode; title?: string }) {
  // Sticky under the mobile app bar (73px) and at the top on desktop, where the sidebar layout has no bar.
  return (
    <th
      scope="col"
      title={title}
      className={cn('sticky top-[73px] z-10 h-9 border-b border-border bg-card px-3 font-medium first:rounded-tl-md last:rounded-tr-md lg:top-0', className)}
    >
      {children}
    </th>
  );
}

function Td({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <td className={cn('border-b border-border/60 px-3 py-1.5 align-middle group-last:border-b-0', className)}>{children}</td>;
}

function TotalCell({ gate, total }: { gate: 'loading' | 'error' | 'ready'; total: ListTotal | undefined }) {
  if (gate === 'loading') return <Skeleton className="ml-auto h-4 w-16" />;
  if (gate === 'error' || !total) return <span className="text-muted-foreground">—</span>;
  if (total.kind === 'not_itemised') return <span className="text-xs text-muted-foreground">{NOT_ITEMISED_TEXT}</span>;
  return (
    <span className="whitespace-nowrap">
      {total.toConfirm > 0 && (
        <span className="mr-2 text-xs text-muted-foreground" title="Lines pending, under review or without an amount yet">
          +{total.toConfirm} to confirm
        </span>
      )}
      {total.text}
    </span>
  );
}
