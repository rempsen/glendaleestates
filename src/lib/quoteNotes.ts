// Notes timeline for a quote (console upgrade, migration 0019 `public.quote_notes`).
// Pure rules (validation, ordering, permissions, relative time, buyer-visible entries) plus a thin API over an injected
// Supabase-like client so scripts/quote-notes.test.ts can assert the exact request shapes.
// RLS: staff/admin read all, insert their own, update/delete their own (admin any); buyers have no access at all.
// Deleting is a soft delete (deleted_at) so the Undo toast can restore the note.

export type NoteVisibility = 'internal' | 'buyer';

export interface QuoteNote {
  id: string;
  submission_id: string;
  body: string;
  visibility: NoteVisibility;
  pinned: boolean;
  author_user_id: string | null;
  author_name: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const NOTE_BODY_MAX = 4000;
export const NOTE_COLUMNS = 'id, submission_id, body, visibility, pinned, author_user_id, author_name, created_at, updated_at, deleted_at';
/** The only columns the console ever writes on UPDATE; author / identity / timestamps are trigger-owned. */
export const NOTE_WRITABLE_KEYS = ['body', 'visibility', 'pinned', 'deleted_at'] as const;
export type NotePatch = Partial<Pick<QuoteNote, typeof NOTE_WRITABLE_KEYS[number]>>;

export const VISIBILITY_LABEL: Record<NoteVisibility, string> = { internal: 'Internal note', buyer: 'Visible to buyer' };

export function validateNoteBody(body: string | null | undefined): { ok: true; value: string } | { ok: false; reason: string } {
  const v = (body ?? '').trim();
  if (!v) return { ok: false, reason: 'Write something first.' };
  if (v.length > NOTE_BODY_MAX) return { ok: false, reason: `Notes are limited to ${NOTE_BODY_MAX.toLocaleString('en-CA')} characters.` };
  return { ok: true, value: v };
}

const time = (s: string) => {
  const n = Date.parse(s);
  return Number.isNaN(n) ? 0 : n;
};

/** Live notes for the stream: deleted ones out, pinned first, then newest first. */
export function sortNotes(notes: readonly QuoteNote[]): QuoteNote[] {
  return notes
    .filter((n) => !n.deleted_at)
    .slice()
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || time(b.created_at) - time(a.created_at) || a.id.localeCompare(b.id));
}

export interface BuyerNoteEntry { id: string; body: string; date: string }

/**
 * Buyer-visible notes for documents (the lead wires this into PDFs): live `visibility = 'buyer'` notes only, pinned
 * first then oldest first so they read in order on paper. Carries the text and date only, never the author.
 */
export function buyerVisibleNoteEntries(notes: readonly QuoteNote[]): BuyerNoteEntry[] {
  return notes
    .filter((n) => !n.deleted_at && n.visibility === 'buyer' && n.body.trim())
    .slice()
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || time(a.created_at) - time(b.created_at))
    .map((n) => ({ id: n.id, body: n.body.trim(), date: n.created_at }));
}

/** Mirrors the RLS: your own notes, or any note when you are an admin. */
export const canEditNote = (note: Pick<QuoteNote, 'author_user_id'>, userId: string | null | undefined, isAdmin: boolean): boolean =>
  isAdmin || (!!userId && note.author_user_id === userId);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Just now", "5 min ago", "3 h ago", "Yesterday", "Dec 3", "Dec 3, 2025" (other years). */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const d = new Date(t);
  const mins = Math.floor((now.getTime() - t) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return `${Math.floor(mins / 60)} h ago`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  const md = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === now.getFullYear() ? md : `${md}, ${d.getFullYear()}`;
}

/** Keeps only writable keys (and drops undefined). */
export function cleanNotePatch(patch: Record<string, unknown>): NotePatch {
  const out: Record<string, unknown> = {};
  for (const k of NOTE_WRITABLE_KEYS) if (patch[k] !== undefined) out[k] = patch[k];
  return out as NotePatch;
}

export function buildNoteInsert(submissionId: string, body: string, visibility: NoteVisibility) {
  return { submission_id: submissionId, body, visibility, pinned: false };
}

// ---- API (client injected) ----

interface Result<T> { data: T | null; error: { message: string } | null }
/** The slice of the Supabase query builder these calls use. */
export interface NotesQuery<T = unknown> extends PromiseLike<Result<T>> {
  select(cols: string): NotesQuery<T>;
  insert(values: unknown): NotesQuery<T>;
  update(values: unknown): NotesQuery<T>;
  eq(col: string, v: unknown): NotesQuery<T>;
  is(col: string, v: null): NotesQuery<T>;
  order(col: string, opts: { ascending: boolean }): NotesQuery<T>;
  single(): NotesQuery<T>;
}
export interface NotesClient { from(table: 'quote_notes'): NotesQuery }

const unwrap = <T>(r: Result<T>, what: string): T => {
  if (r.error) throw new Error(r.error.message);
  if (r.data == null) throw new Error(`${what} returned nothing`);
  return r.data;
};

/** Live notes of a quote (soft-deleted ones excluded), newest first. */
export async function listNotes(client: NotesClient, submissionId: string): Promise<QuoteNote[]> {
  const r = await client.from('quote_notes').select(NOTE_COLUMNS).eq('submission_id', submissionId).is('deleted_at', null)
    .order('created_at', { ascending: false });
  return sortNotes(unwrap(r as Result<QuoteNote[]>, 'Notes'));
}

export async function createNote(client: NotesClient, submissionId: string, body: string, visibility: NoteVisibility): Promise<QuoteNote> {
  const v = validateNoteBody(body);
  if (v.ok === false) throw new Error(v.reason);
  const r = await client.from('quote_notes').insert(buildNoteInsert(submissionId, v.value, visibility)).select(NOTE_COLUMNS).single();
  return unwrap(r as Result<QuoteNote>, 'Saving the note');
}

export async function updateNote(client: NotesClient, id: string, patch: NotePatch): Promise<QuoteNote> {
  const values = cleanNotePatch(patch as Record<string, unknown>);
  if ('body' in values) {
    const v = validateNoteBody(values.body);
    if (v.ok === false) throw new Error(v.reason);
    values.body = v.value;
  }
  // Zero rows (RLS: not your note) comes back as an error from .single().
  const r = await client.from('quote_notes').update(values).eq('id', id).select(NOTE_COLUMNS).single();
  return unwrap(r as Result<QuoteNote>, 'Updating the note');
}

export const softDeleteNote = (client: NotesClient, id: string, at: Date = new Date()) =>
  updateNote(client, id, { deleted_at: at.toISOString() });

export const restoreNote = (client: NotesClient, id: string) => updateNote(client, id, { deleted_at: null });
