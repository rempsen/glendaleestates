// Cmd/Ctrl-K command palette for the admin area (mounted once in AdminLayout).
// Three groups: actions the current page registered (src/lib/commandRegistry.ts, e.g. the quote console), homes by
// unit / buyer (rankQuotes from src/lib/quoteSearch.ts, recents first) and admin pages the role may open (navItemsFor).
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Command as CommandIcon, Home } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useRole } from '@/hooks/useRole';
import { navItemsFor } from '@/lib/rolePermissions';
import { pushRecent, rankQuotes, readRecents, type QuoteRow } from '@/lib/quoteSearch';
import {
  actionMatches, commandRegistry, groupActions, isMacPlatform, matchesShortcut, shortcutKeys, textMatches,
} from '@/lib/commandRegistry';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

const MAX_HOMES = 7;
const store = () => (typeof window !== 'undefined' ? window.localStorage : null);

function Keys({ shortcut, mac }: { shortcut: string; mac: boolean }) {
  return (
    <CommandShortcut className="flex gap-1 tracking-normal">
      {shortcutKeys(shortcut, mac).map((k, i) => (
        <kbd key={i} className="min-w-5 rounded border border-border bg-muted px-1 text-center font-sans text-[11px] leading-5 text-muted-foreground">{k}</kbd>
      ))}
    </CommandShortcut>
  );
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [homes, setHomes] = useState<QuoteRow[] | null>(null);
  const navigate = useNavigate();
  const { role } = useRole();
  const mac = typeof navigator !== 'undefined' && isMacPlatform(navigator.platform);
  const actions = useSyncExternalStore(commandRegistry.subscribe, commandRegistry.list, commandRegistry.list);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matchesShortcut(e, 'mod+k', mac)) { e.preventDefault(); setOpen((o) => !o); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mac]);

  // Homes load on first open (staff-readable buyer_selections, the same columns as /admin/quotes).
  useEffect(() => {
    if (!open || homes) return;
    let cancelled = false;
    void supabase.from('buyer_selections').select('id, unit_number, first_name, last_name, email, status, updated_at')
      .order('updated_at', { ascending: false })
      .then(({ data }) => { if (!cancelled) setHomes((data ?? []) as QuoteRow[]); });
    return () => { cancelled = true; };
  }, [open, homes]);
  useEffect(() => { if (!open) setQuery(''); }, [open]);

  const groups = useMemo(() => groupActions(actions.filter((a) => actionMatches(a, query))), [actions, query]);
  const pages = useMemo(() => navItemsFor(role).filter((i) => textMatches([i.label], query)), [role, query]);
  const homeResults = useMemo(
    () => (homes ? rankQuotes(homes, query, readRecents(store())).slice(0, MAX_HOMES) : []),
    [homes, query],
  );

  const run = (fn: () => void) => { setOpen(false); window.setTimeout(fn, 0); };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="top-[20%] translate-y-0 overflow-hidden p-0 shadow-lg sm:max-w-xl">
      <DialogTitle className="sr-only">Command palette</DialogTitle>
      <DialogDescription className="sr-only">Search homes, jump to a page, or run an action on this quote.</DialogDescription>
      {/* Filtering is ours (word-prefix for actions and pages, rankQuotes for homes), so cmdk's own filter is off. */}
      <Command shouldFilter={false} loop className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group]]:px-2 [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-2.5">
        <CommandInput value={query} onValueChange={setQuery} placeholder="Search homes by unit or buyer, pages, actions…" />
        <CommandList className="max-h-[min(60vh,26rem)]">
          <CommandEmpty>{homes === null ? 'Loading homes…' : 'Nothing matches. Try a unit number or a last name.'}</CommandEmpty>
          {groups.map((g) => (
            <CommandGroup key={g.group} heading={g.group}>
              {g.actions.map((a) => (
                <CommandItem key={a.id} value={`action:${a.id}`} disabled={a.disabled} onSelect={() => run(a.run)}>
                  <CommandIcon className="mr-2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  {a.title}
                  {a.shortcut && <Keys shortcut={a.shortcut} mac={mac} />}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          {homeResults.length > 0 && (
            <CommandGroup heading={query.trim() ? 'Homes' : 'Recent homes'}>
              {homeResults.map((h) => (
                <CommandItem
                  key={h.id} value={`home:${h.id}`}
                  onSelect={() => run(() => { pushRecent(store(), h.id); navigate(`/admin/quotes/${h.id}`); })}
                >
                  <Home className="mr-2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span className="w-20 shrink-0 font-medium tabular-nums">Unit {h.unit_number}</span>
                  <span className="truncate">{`${h.first_name} ${h.last_name}`.trim()}</span>
                  <span className="ml-auto truncate pl-3 text-xs text-muted-foreground">{h.email}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {pages.length > 0 && (
            <CommandGroup heading="Go to">
              {pages.map((p) => (
                <CommandItem key={p.path} value={`page:${p.path}`} onSelect={() => run(() => navigate(p.path))}>
                  <ArrowRight className="mr-2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  {p.label}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </Command>
      </DialogContent>
    </Dialog>
  );
}
