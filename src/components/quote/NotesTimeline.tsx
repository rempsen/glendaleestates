// Notes timeline for one quote (console upgrade, table public.quote_notes, migration 0019).
// Composer on top (⌘/Ctrl-Enter posts, Internal / Visible to buyer), then the stream: pinned first, newest first.
// Edit and delete your own notes (admins any, mirroring RLS); delete is soft with an Undo toast that restores it.
// Buyer-visible notes reach buyers only through documents (buyerVisibleNoteEntries), never directly.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Eye, EyeOff, MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';
import {
  canEditNote, createNote, listNotes, relativeTime, restoreNote, softDeleteNote, sortNotes, updateNote, validateNoteBody,
  NOTE_BODY_MAX, type NotesClient, type NoteVisibility, type QuoteNote,
} from '@/lib/quoteNotes';
import { ADD_NOTE_EVENT, isMacPlatform, shortcutKeys } from '@/lib/commandRegistry';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

const client = supabase as unknown as NotesClient;
const isSubmitKey = (e: KeyboardEvent) => e.key === 'Enter' && (e.metaKey || e.ctrlKey);

function VisibilityToggle({ value, onChange, idPrefix }: { value: NoteVisibility; onChange: (v: NoteVisibility) => void; idPrefix: string }) {
  const opt = (v: NoteVisibility, label: string, Icon: typeof Eye) => (
    <button
      type="button" role="radio" aria-checked={value === v} id={`${idPrefix}-${v}`}
      onClick={() => onChange(v)}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-[calc(var(--radius)-4px)] px-2.5 text-xs font-medium transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        value === v ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />{label}
    </button>
  );
  return (
    <div role="radiogroup" aria-label="Who sees this note" className="inline-flex rounded-md bg-muted p-0.5">
      {opt('internal', 'Internal note', EyeOff)}
      {opt('buyer', 'Visible to buyer', Eye)}
    </div>
  );
}

function NoteItem({
  note, editable, onSave, onDelete, onPin,
}: {
  note: QuoteNote; editable: boolean;
  onSave: (body: string, visibility: NoteVisibility) => Promise<boolean>;
  onDelete: () => void; onPin: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note.body);
  const [vis, setVis] = useState<NoteVisibility>(note.visibility);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    const ok = await onSave(draft, vis);
    setSaving(false);
    if (ok) setEditing(false);
  };
  const edited = note.updated_at && note.created_at && Date.parse(note.updated_at) - Date.parse(note.created_at) > 60_000;
  return (
    <li className="group px-4 py-3">
      <div className="flex items-baseline gap-2 text-xs text-muted-foreground">
        {note.pinned && <Pin className="h-3 w-3 shrink-0 self-center text-foreground" aria-label="Pinned" />}
        <span className="font-medium text-foreground">{note.author_name || 'Staff'}</span>
        <time dateTime={note.created_at} title={new Date(note.created_at).toLocaleString('en-CA')}>{relativeTime(note.created_at)}</time>
        {edited && <span>· edited</span>}
        {note.visibility === 'buyer' && (
          <span className="inline-flex items-center gap-1 text-primary"><Eye className="h-3 w-3" aria-hidden="true" />Visible to buyer</span>
        )}
        {editable && !editing && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost" size="icon" aria-label="Note actions"
                className="ml-auto h-7 w-7 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100"
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => { setDraft(note.body); setVis(note.visibility); setEditing(true); }}>
                <Pencil className="mr-2 h-4 w-4" />Edit
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onPin}>
                {note.pinned ? <><PinOff className="mr-2 h-4 w-4" />Unpin</> : <><Pin className="mr-2 h-4 w-4" />Pin to top</>}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={onDelete}>
                <Trash2 className="mr-2 h-4 w-4" />Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {editing ? (
        <div className="mt-2 grid gap-2">
          <Textarea
            autoFocus value={draft} rows={3} maxLength={NOTE_BODY_MAX} aria-label="Edit note"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (isSubmitKey(e)) { e.preventDefault(); void save(); }
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEditing(false); }
            }}
          />
          <div className="flex items-center gap-2">
            <VisibilityToggle value={vis} onChange={setVis} idPrefix={`edit-${note.id}`} />
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setEditing(false)}>Cancel</Button>
            <Button size="sm" onClick={() => void save()} disabled={saving}>Save</Button>
          </div>
        </div>
      ) : (
        <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{note.body}</p>
      )}
    </li>
  );
}

export function NotesTimeline({ submissionId }: { submissionId: string }) {
  const { user } = useAuth();
  const { isAdmin } = useRole();
  const [notes, setNotes] = useState<QuoteNote[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [visibility, setVisibility] = useState<NoteVisibility>('internal');
  const [posting, setPosting] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const mac = typeof navigator !== 'undefined' && isMacPlatform(navigator.platform);

  const load = useCallback(async () => {
    try {
      setNotes(await listNotes(client, submissionId));
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
      setNotes((n) => n ?? []);
    }
  }, [submissionId]);
  useEffect(() => { setNotes(null); void load(); }, [load]);

  useEffect(() => {
    const focus = () => {
      sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      composerRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener(ADD_NOTE_EVENT, focus);
    return () => window.removeEventListener(ADD_NOTE_EVENT, focus);
  }, []);

  const replace = (n: QuoteNote) => setNotes((list) => sortNotes([...(list ?? []).filter((x) => x.id !== n.id), n]));

  const post = async () => {
    const v = validateNoteBody(draft);
    if (v.ok === false) { toast.error(v.reason); return; }
    setPosting(true);
    try {
      replace(await createNote(client, submissionId, v.value, visibility));
      setDraft('');
    } catch (e) {
      toast.error('Could not post the note', { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setPosting(false);
    }
  };

  const save = async (note: QuoteNote, body: string, vis: NoteVisibility) => {
    try {
      replace(await updateNote(client, note.id, { body, visibility: vis }));
      return true;
    } catch (e) {
      toast.error('Could not save the note', { description: e instanceof Error ? e.message : String(e) });
      return false;
    }
  };
  const pin = async (note: QuoteNote) => {
    try { replace(await updateNote(client, note.id, { pinned: !note.pinned })); } catch (e) {
      toast.error('Could not pin the note', { description: e instanceof Error ? e.message : String(e) });
    }
  };
  const remove = async (note: QuoteNote) => {
    setNotes((list) => (list ?? []).filter((x) => x.id !== note.id));
    try {
      await softDeleteNote(client, note.id);
      toast('Note deleted', {
        action: {
          label: 'Undo',
          onClick: () => { void restoreNote(client, note.id).then(replace).catch(() => { toast.error('Could not restore the note'); void load(); }); },
        },
      });
    } catch (e) {
      replace(note);
      toast.error('Could not delete the note', { description: e instanceof Error ? e.message : String(e) });
    }
  };

  const live = notes ?? [];
  return (
    <section ref={sectionRef} aria-labelledby="notes-timeline-h" className="scroll-mt-4 rounded-lg border border-border bg-card">
      <header className="flex items-baseline justify-between px-4 pb-2 pt-3">
        <h2 id="notes-timeline-h" className="text-sm font-semibold">Notes</h2>
        {notes && <span className="text-xs tabular-nums text-muted-foreground">{live.length ? `${live.length} note${live.length === 1 ? '' : 's'}` : ''}</span>}
      </header>

      <form
        className="mx-4 mb-3 rounded-md border border-input bg-background focus-within:ring-2 focus-within:ring-ring"
        onSubmit={(e) => { e.preventDefault(); void post(); }}
      >
        <Textarea
          ref={composerRef} value={draft} rows={2} maxLength={NOTE_BODY_MAX}
          placeholder="Add a note about this home…" aria-label="New note"
          className="min-h-[3.5rem] resize-y border-0 bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (isSubmitKey(e)) { e.preventDefault(); void post(); } }}
        />
        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 px-2 py-1.5">
          <VisibilityToggle value={visibility} onChange={setVisibility} idPrefix="new-note" />
          <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">
            <kbd className="font-sans">{shortcutKeys('mod+enter', mac).join(mac ? '' : '+')}</kbd> to post
          </span>
          <Button type="submit" size="sm" disabled={posting || !draft.trim()}>Post</Button>
        </div>
      </form>

      {loadError && (
        <div role="alert" className="mx-4 mb-3 flex items-center gap-3 text-sm text-destructive">
          Could not load notes: {loadError}
          <Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>
        </div>
      )}
      {notes === null ? (
        <div className="space-y-3 px-4 pb-4" aria-busy="true" aria-label="Loading notes">
          {[0, 1].map((i) => (
            <div key={i} className="space-y-1.5"><Skeleton className="h-3 w-40" /><Skeleton className="h-4 w-full" /></div>
          ))}
        </div>
      ) : live.length === 0 ? (
        !loadError && <p className="px-4 pb-4 text-sm text-muted-foreground">No notes yet. Write the first one above.</p>
      ) : (
        <ul className="divide-y divide-border border-t border-border" aria-label="Notes, newest first">
          {live.map((n) => (
            <NoteItem
              key={n.id} note={n} editable={canEditNote(n, user?.id, isAdmin)}
              onSave={(body, vis) => save(n, body, vis)} onDelete={() => void remove(n)} onPin={() => void pin(n)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
