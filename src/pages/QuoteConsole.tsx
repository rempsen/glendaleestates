// Meeting console (Phase 2 Task 8, spec §6.10 + §6.16): the one screen where staff rework a buyer's quote with the
// buyer beside them. Lines edit inline and autosave (useQuoteLines); RunningTotal is the only place totals render;
// every preview / export / navigation goes through guardedAction (flush first, refuse while unsaved).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { AdminLayout } from '@/components/AdminLayout';
import { useQuoteLines } from '@/hooks/useQuoteLines';
import { useDynamicPricing } from '@/hooks/useDynamicPricing';
import { useLineReviews } from '@/hooks/useLineReviews';
import { SECTION_ORDER, type LineStatus, type Section } from '@/lib/quoteLines';
import type { LinePatch, StoredLine } from '@/lib/quoteLinesReducer';
import { baseSpecFor } from '@/lib/baseSpec';
import { normalizeUnitTypeCode } from '@/lib/upgradeCostData';
import { parseCustomPricing } from '@/lib/customPricing';
import { peopleFromDirectory, presetSourceFromDynamic, SECTION_LABELS, type LineDraft, type PresetPerson } from '@/lib/addLinePresets';
import { needsReason, STATUS_OPTIONS } from '@/lib/statusChange';
import { applyStatusChange } from '@/lib/lineEdits';
import { guardedAction } from '@/lib/guardedAction';
import { RECIPIENTS_KEY, parseStoredRecipients } from '@/lib/notificationRecipients';
import { consoleRenderers } from '@/lib/consoleRenderers';
import type { SubmissionEditState } from '@/lib/submissionUpdatePayload';
import { ConsoleHeader } from '@/components/quote/ConsoleHeader';
import { quoteWorkflowContext, type WorkflowTimestamps } from '@/lib/workflow/quoteStatusMachine';
import { runOutputAction, type OutputAction } from '@/lib/consoleActions';
import { SectionGroup } from '@/components/quote/SectionGroup';
import { isSaveKey, lineAnchor, sectionAnchor } from '@/components/quote/consoleCells';
import { AddLineMenu } from '@/components/quote/AddLineMenu';
import { NotesPanels } from '@/components/quote/NotesPanels';
import { TasksPanel } from '@/components/quote/TasksPanel';
import { ClientNotesPanel, type ClientNoteSaveOutcome } from '@/components/quote/ClientNotesPanel';
import { isClientNotesConflict, CLIENT_NOTES_CONFLICT_MESSAGE, saveClientNotes, type ClientNotesPatch } from '@/lib/clientNotes';
import { FOLLOWUPS_CONFLICT_MESSAGE, saveNotes, type NotesPatch } from '@/lib/followUps';
import { DocumentsPanel } from '@/components/quote/DocumentsPanel';
import { ItemiseBanner } from '@/components/quote/ItemiseBanner';
import { ALREADY_ITEMISED_TEXT, consoleItemiseState, itemiseSubmission, ITEMISE_LOCKED_REASON } from '@/lib/itemiseQuote';
import { RunningTotal } from '@/components/quote/RunningTotal';
// Console upgrade: line inspector, notes timeline, palette commands.
import { LineInspector } from '@/components/quote/LineInspector';
import { NotesTimeline } from '@/components/quote/NotesTimeline';
import { useConsoleCommands } from '@/hooks/useConsoleCommands';
import { inspectedLineId, neighbourLineId } from '@/lib/lineInspector';
import { Skeleton } from '@/components/ui/skeleton';
import { SubmissionEditor } from '@/components/admin/SubmissionEditor';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Row = SubmissionEditState & {
  id: string; unit_number: string; first_name: string; last_name: string; unit_type: string | null;
  estimated_possession_date?: string | null; status?: string | null; custom_pricing?: unknown; updated_at?: string;
};

interface ReasonPrompt { line: StoredLine; to: LineStatus; note: string; error: string | null }

/** Commits the focused cell's draft (EditableCell commits on blur) before the flush gate runs. */
const blurFocused = () => {
  const el = document.activeElement;
  if (el instanceof HTMLElement) el.blur();
};

/** Staff and admins who can be flagged, via the staff_directory() RPC (migration 0009: user_roles RLS is admin-or-own). */
async function loadPeople(): Promise<PresetPerson[]> {
  const { data, error } = await supabase.rpc('staff_directory');
  if (error) throw error;
  return peopleFromDirectory(data ?? []);
}

async function loadRecipients(): Promise<string[] | null> {
  const { data, error } = await supabase.from('portal_settings' as never).select('value').eq('key', RECIPIENTS_KEY).maybeSingle();
  if (error || !data) return null; // admin-only table: staff simply get no default assignee
  return parseStoredRecipients((data as { value: unknown }).value);
}

export default function QuoteConsole() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [row, setRow] = useState<Row | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [people, setPeople] = useState<PresetPerson[]>([]);
  const [recipients, setRecipients] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<OutputAction | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [prompt, setPrompt] = useState<ReasonPrompt | null>(null);

  const unitLabel = row ? `Unit ${row.unit_number}` : undefined;
  const q = useQuoteLines(id, { unitLabel });
  const dyn = useDynamicPricing();
  const reviews = useLineReviews(id);

  const loadRow = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase.from('buyer_selections').select('*').eq('id', id).maybeSingle();
    if (error || !data) { setRowError(error?.message ?? 'Quote not found'); return; }
    setRowError(null);
    setRow({ ...data, area_upgrades: Array.isArray(data.area_upgrades) ? data.area_upgrades : [] } as unknown as Row);
  }, [id]);

  useEffect(() => { void loadRow(); }, [loadRow]);
  useEffect(() => {
    void loadPeople().then(setPeople).catch(() => setPeople([]));
    void loadRecipients().then(setRecipients).catch(() => setRecipients(null));
  }, []);

  const unitCode = row?.unit_type ? normalizeUnitTypeCode(row.unit_type) : null;
  const baseSpec = useMemo(() => baseSpecFor(unitCode), [unitCode]);
  const presetSource = useMemo(
    () => (dyn.loaded && !dyn.error ? presetSourceFromDynamic(dyn, unitCode) : null),
    [dyn, unitCode],
  );
  const followUps = useMemo(() => parseCustomPricing(row?.custom_pricing).followUps ?? [], [row?.custom_pricing]);
  const basementNotes = useMemo(() => parseCustomPricing(row?.custom_pricing).basementNotes ?? '', [row?.custom_pricing]);
  const [notesSaving, setNotesSaving] = useState(false);
  // Follow-ups / basement notes: the only custom_pricing writer (src/lib/followUps.ts), conditional on updated_at.
  const onSaveNotes = useCallback(async (patch: NotesPatch) => {
    if (!row) return;
    setNotesSaving(true);
    try {
      const r = await saveNotes(supabase as never, row.id, row.updated_at, patch);
      if (r.ok === true) setRow((prev) => (prev ? { ...prev, custom_pricing: r.custom_pricing, updated_at: r.updated_at } as Row : prev));
      else if (r.conflict === true) { toast.warning(FOLLOWUPS_CONFLICT_MESSAGE); await loadRow(); }
      else toast.error('Could not save notes', { description: r.error });
    } finally {
      setNotesSaving(false);
    }
  }, [row, loadRow]);

  // Client-facing notes (buyer PDF "Your Comments & Notes"): src/lib/clientNotes.ts, conditional on updated_at.
  const onSaveClientNotes = useCallback(async (patch: ClientNotesPatch): Promise<ClientNoteSaveOutcome> => {
    if (!row) return 'error';
    try {
      const r = await saveClientNotes(supabase as never, row.id, patch, row.updated_at);
      setRow((prev) => (prev ? { ...prev, ...r.values, area_upgrades: Array.isArray(r.values.area_upgrades) ? r.values.area_upgrades : [], updated_at: r.updated_at } as Row : prev));
      if (r.auditFailed) toast.warning('Client note saved, but its history entry was not recorded');
      return 'saved';
    } catch (e) {
      if (isClientNotesConflict(e)) { toast.warning(CLIENT_NOTES_CONFLICT_MESSAGE); await loadRow(); return 'conflict'; }
      toast.error('Could not save the client note', { description: e instanceof Error ? e.message : String(e) });
      return 'error';
    }
  }, [row, loadRow]);

  const bySection = useMemo(() => {
    const m = new Map<Section, StoredLine[]>(SECTION_ORDER.map((s) => [s, []]));
    for (const l of q.lines) if (l.status !== 'removed') m.get(l.section)?.push(l);
    return m;
  }, [q.lines]);

  // Line inspector: display order across sections; the open line closes itself if it disappears (removed / reloaded).
  const ordered = useMemo(() => SECTION_ORDER.flatMap((s) => bySection.get(s) ?? []), [bySection]);
  const orderedIds = useMemo(() => ordered.map((l) => l.id), [ordered]);
  const [inspectId, setInspectId] = useState<string | null>(null);
  const openId = inspectedLineId(orderedIds, inspectId);
  const inspected = openId ? ordered[orderedIds.indexOf(openId)] : null;
  const navigateInspector = useCallback((dir: -1 | 1) => {
    const next = neighbourLineId(orderedIds, openId, dir);
    if (!next) return;
    setInspectId(next);
    document.getElementById(lineAnchor(next))?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [orderedIds, openId]);
  const [addLineSignal, setAddLineSignal] = useState<{ section: Section; n: number } | null>(null);

  // ⌘/Ctrl+S saves now. Cells commit their draft on the same keydown before this handler runs.
  // Deep link #line-<id> (pricing queue, Teams card): scroll to the row once it has rendered and flash it.
  const location = useLocation();
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    const hash = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (!hash.startsWith(lineAnchor('')) || scrolledTo.current === hash) return;
    const el = document.getElementById(hash);
    if (!el) return;
    scrolledTo.current = hash;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('ring-2', 'ring-amber-500');
    // No cleanup: the effect re-runs on every line change and must not cancel the un-highlight.
    window.setTimeout(() => el.classList.remove('ring-2', 'ring-amber-500'), 2500);
  }, [location.hash, q.lines]);

  // Deep link #documents (Submissions page "Send for signature…"): scroll once the page has rendered.
  const scrolledToDocuments = useRef(false);
  useEffect(() => {
    if (location.hash !== '#documents' || scrolledToDocuments.current || !row) return;
    const el = document.getElementById('documents');
    if (!el) return;
    scrolledToDocuments.current = true;
    requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [location.hash, row]);

  const { flush } = q;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isSaveKey(e)) {
        e.preventDefault();
        void flush();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flush]);

  /** Flush, then run only if every line saved (Review Focus 1). Refusals toast the reason. */
  const guarded = useCallback(async (what: OutputAction | null, run: () => Promise<void> | void): Promise<boolean> => {
    setBusy(what);
    try {
      const r = await guardedAction({ commitFocused: blurFocused, flush: q.flush, snapshot: q.snapshot }, run);
      if (r.ok === false) toast.error('Not yet — changes are not saved', { description: r.reason });
      return r.ok;
    } catch (e) {
      toast.error('That did not work', { description: e instanceof Error ? e.message : String(e) });
      return false;
    } finally {
      setBusy(null);
    }
  }, [q.flush, q.snapshot]);

  /** Send for signature: the same flush gate as the outputs, but the caller shows the refusal. */
  const flushSaved = useCallback(async (): Promise<{ ok: true } | { ok: false; reason: string }> => {
    const r = await guardedAction({ commitFocused: blurFocused, flush: q.flush, snapshot: q.snapshot }, () => undefined);
    if (r.ok === false) return { ok: false, reason: r.reason };
    return { ok: true };
  }, [q.flush, q.snapshot]);
  const { currentLines } = q;
  const currentQuote = useCallback(() => ({ lines: currentLines(), gstRate: dyn.loaded && !dyn.error ? dyn.gstRate : null }), [currentLines, dyn.loaded, dyn.error, dyn.gstRate]);

  const onAction = (action: OutputAction) => {
    if (!id) return;
    // Open the preview tab now (user gesture) so Safari does not block it after the await.
    const win = action === 'preview' ? window.open('', '_blank') : null;
    void guarded(action, () => runOutputAction(action, id, consoleRenderers, win))
      .then((ok) => { if (!ok && win && !win.closed) win.close(); });
  };
  const onBack = () => { void guarded(null, () => navigate('/admin/quotes')); };

  const patch = useCallback((lineId: string, p: LinePatch) => { q.upsert({ id: lineId, ...p }); }, [q]);

  // Itemise-first (final fix wave C1): no stored wizard / migration line → banner, edits locked.
  const itemise = consoleItemiseState({ loading: q.loading, loadError: q.loadError, lines: q.lines });
  const [itemising, setItemising] = useState(false);
  const onItemise = useCallback(async () => {
    if (!id) return;
    setItemising(true);
    try {
      // Flush first so no local edit is pending when the stored set is reloaded.
      await q.flush();
      const r = await itemiseSubmission(supabase, id);
      if (r.status === 'empty') { toast.error('Nothing to itemise for this unit'); return; }
      if (r.status === 'already') toast.info(ALREADY_ITEMISED_TEXT);
      else toast.success(`Itemised: ${r.count} lines`);
      await q.refresh();
    } catch (e) {
      toast.error('Could not itemise this quote', { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setItemising(false);
    }
  }, [id, q]);

  const changeStatus = useCallback((line: StoredLine, to: LineStatus) => {
    if (itemise.locked) { toast.error(ITEMISE_LOCKED_REASON); return; }
    if (to === line.status) return;
    if (needsReason(to)) { setPrompt({ line, to, note: line.client_note ?? '', error: null }); return; }
    const r = applyStatusChange(line, to);
    if (r.ok === false) { toast.error(r.reason); return; }
    q.upsert({ id: line.id, ...r.patch });
  }, [q, itemise.locked]);

  const confirmReason = () => {
    if (!prompt) return;
    const r = applyStatusChange(prompt.line, prompt.to, prompt.note);
    if (r.ok === false) { setPrompt({ ...prompt, error: r.reason }); return; }
    q.upsert({ id: prompt.line.id, ...r.patch });
    setPrompt(null);
  };

  const removeLine = useCallback((line: StoredLine) => {
    const before = line.status;
    // A line never saved is dropped locally by remove(); undo re-creates it instead of editing a missing id.
    const neverSaved = line.updated_at === '';
    q.remove(line.id);
    const undo = () => {
      if (!neverSaved) { q.upsert({ id: line.id, status: before }); return; }
      const { id: _id, submission_id: _s, updated_at: _u, created_at: _c, counts_in_total: _t, ...fields } = line;
      q.createLine(fields);
    };
    toast(`Removed: ${line.label}`, { description: line.location || undefined, action: { label: 'Undo', onClick: undo } });
  }, [q]);

  /** Move within the section by swapping with its neighbour in the global order. */
  const moveLine = useCallback((line: StoredLine, dir: -1 | 1) => {
    const list = bySection.get(line.section) ?? [];
    const neighbour = list[list.indexOf(line) + dir];
    if (!neighbour) return;
    const ids = q.lines.map((l) => l.id);
    const a = ids.indexOf(line.id); const b = ids.indexOf(neighbour.id);
    [ids[a], ids[b]] = [ids[b], ids[a]];
    q.reorder(ids);
  }, [bySection, q]);

  const createLine = useCallback((draft: LineDraft) => {
    if (q.loading) { toast.error('Lines are still loading — try again in a moment.'); return; }
    if (itemise.locked) { toast.error(ITEMISE_LOCKED_REASON); return; }
    q.createLine(draft);
  }, [q, itemise.locked]);

  useConsoleCommands({
    addLine: () => {
      const section = inspected?.section ?? 'other';
      document.getElementById(sectionAnchor(section))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setAddLineSignal((p) => ({ section, n: (p?.n ?? 0) + 1 }));
    },
    openInspector: () => {
      const row = (document.activeElement as HTMLElement | null)?.closest?.('[data-line-row]');
      const focusedId = row?.id.startsWith(lineAnchor('')) ? row.id.slice(lineAnchor('').length) : null;
      setInspectId(focusedId && orderedIds.includes(focusedId) ? focusedId : orderedIds[0] ?? null);
    },
    downloadPdf: () => onAction('pdf_client'),
    downloadStaffPdf: () => onAction('pdf_staff'),
    outputsEnabled: !(q.loading || !!q.loadError || !row) && !busy,
    addLineEnabled: !itemise.locked && !q.loading,
  });

  if (!id) return null;
  const addDisabled = itemise.locked;

  return (
    <AdminLayout>
      <div className="pb-24 xl:pb-0">
        <ConsoleHeader
          unitNumber={row?.unit_number ?? null}
          buyerName={row ? `${row.first_name} ${row.last_name}`.trim() : ''}
          unitType={row?.unit_type ?? null}
          possession={row?.estimated_possession_date ?? null}
          status={row?.status ?? null}
          busy={busy}
          outputsDisabled={q.loading || !!q.loadError || !row}
          onBack={onBack}
          onAction={onAction}
          onEditBuyer={() => setEditOpen(true)}
          // Status workflow (src/lib/workflow/quoteStatusMachine.ts): next steps + guards from the loaded lines.
          workflow={row ? {
            submissionId: row.id,
            timestamps: row as unknown as Partial<WorkflowTimestamps>,
            context: quoteWorkflowContext({ loading: q.loading, error: q.loadError, lines: q.lines, gstRate: dyn.loaded && !dyn.error ? dyn.gstRate : null }),
            onChanged: (c) => setRow((prev) => (prev ? { ...prev, status: c.status, ...c.timestamps, ...(c.updatedAt ? { updated_at: c.updatedAt } : {}) } as Row : prev)),
            onConflict: () => { void loadRow(); },
          } : undefined}
        />

        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1 space-y-3">
            {rowError && <p role="alert" className="text-sm text-destructive">{rowError}</p>}
            {q.loadError && (
              <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
                Could not load lines: {q.loadError}
                <Button size="sm" variant="outline" onClick={() => void q.refresh()}>Retry</Button>
              </div>
            )}
            <nav aria-label="Sections" className="flex flex-wrap gap-1.5 text-xs">
              {SECTION_ORDER.map((s) => (
                <button
                  key={s} type="button"
                  className="rounded-full border border-border bg-background px-2.5 py-1 tabular-nums text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => document.getElementById(sectionAnchor(s))?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                >
                  {SECTION_LABELS[s]}{bySection.get(s)?.length ? ` · ${bySection.get(s)?.length}` : ''}
                </button>
              ))}
            </nav>
            {q.loading && !q.lines.length && (
              <div className="space-y-3" aria-busy="true" aria-label="Loading lines">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="space-y-2 rounded-lg border border-border bg-card p-3">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-4/5" />
                  </div>
                ))}
              </div>
            )}
            {itemise.needsItemising && <ItemiseBanner busy={itemising} disabled={!row} onItemise={() => void onItemise()} />}

            {SECTION_ORDER.map((s) => (
              <SectionGroup
                key={s}
                section={s}
                lines={bySection.get(s) ?? []}
                people={people}
                onPatch={patch}
                onStatusChange={changeStatus}
                onRemove={removeLine}
                onMove={moveLine}
                reviews={reviews}
                onOpen={(l) => setInspectId(l.id)}
                selectedId={openId}
                addMenu={(
                  <AddLineMenu
                    section={s} source={presetSource} baseSpec={baseSpec} people={people} recipients={recipients}
                    disabled={addDisabled} onCreate={createLine}
                    openSignal={addLineSignal?.section === s ? addLineSignal.n : undefined}
                  />
                )}
              />
            ))}

            {row && <ClientNotesPanel row={row} onSave={onSaveClientNotes} />}

            <TasksPanel submissionId={id} lines={q.lines} people={people} />

            <NotesTimeline submissionId={id} />

            <NotesPanels lines={q.lines} followUps={followUps} basementNotes={basementNotes} onSaveNotes={(p) => { void onSaveNotes(p); }} saving={notesSaving} />

            <DocumentsPanel
              submission={row ? { id: row.id, unit_number: row.unit_number, email: row.email ?? null } : null}
              lines={q.lines}
              gstRate={dyn.loaded && !dyn.error ? dyn.gstRate : null}
              flushSaved={flushSaved}
              current={currentQuote}
              lockedReason={itemise.locked ? ITEMISE_LOCKED_REASON : null}
            />
          </div>

          {/* Rail on wide screens; at iPad landscape (1024) and below it collapses to the bottom total bar. */}
          <div className="hidden shrink-0 xl:block">
            <RunningTotal lines={q.lines} gstRate={dyn.gstRate} buyerView={false} saveState={q.saveState} onRetry={() => void q.flush()} variant="desktop" headerHeight="0px" />
          </div>
          <div className="xl:hidden">
            <RunningTotal lines={q.lines} gstRate={dyn.gstRate} buyerView={false} saveState={q.saveState} onRetry={() => void q.flush()} variant="mobile" />
          </div>
        </div>
      </div>

      <LineInspector
        line={inspected}
        position={{ index: openId ? orderedIds.indexOf(openId) + 1 : 0, count: orderedIds.length }}
        allLines={q.lines}
        gstRate={dyn.gstRate}
        saveState={q.saveState}
        lockedReason={itemise.locked ? ITEMISE_LOCKED_REASON : null}
        onClose={() => {
          const back = openId ? document.getElementById(lineAnchor(openId)) : null;
          setInspectId(null);
          back?.focus({ preventScroll: true });
        }}
        onNavigate={navigateInspector}
        onPatch={patch}
        onStatusChange={changeStatus}
      />

      <Dialog open={!!prompt} onOpenChange={(o) => { if (!o) setPrompt(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{STATUS_OPTIONS.find((o) => o.value === prompt?.to)?.label}: reason for the buyer</DialogTitle>
            <DialogDescription>
              {prompt ? `${prompt.line.location ? `${prompt.line.location} · ` : ''}${prompt.line.label}. ` : ''}
              This note prints on the quote; the line stays out of the total.
            </DialogDescription>
          </DialogHeader>
          <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); confirmReason(); }}>
            <Label htmlFor="status-reason">Client note (printed)</Label>
            <Textarea
              id="status-reason" autoFocus rows={3} value={prompt?.note ?? ''}
              onChange={(e) => prompt && setPrompt({ ...prompt, note: e.target.value, error: null })}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); confirmReason(); } }}
            />
            {prompt?.error && <p role="alert" className="text-sm text-destructive">{prompt.error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPrompt(null)}>Cancel</Button>
              <Button type="submit">Set status</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader className="sr-only">
            <DialogTitle>Edit buyer details</DialogTitle>
            <DialogDescription>Buyer identity and wizard answers. Quote lines are edited in the console.</DialogDescription>
          </DialogHeader>
          {row && (
            <SubmissionEditor
              buyerDetailsOnly
              submission={row}
              onSaved={(updated) => { setRow({ ...row, ...updated } as Row); void q.flush().then(q.refresh); }}
              onSave={() => setEditOpen(false)}
              onCancel={() => setEditOpen(false)}
              onConflict={() => { setEditOpen(false); void loadRow(); }}
            />
          )}
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
