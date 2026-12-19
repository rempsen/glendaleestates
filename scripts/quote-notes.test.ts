// Console upgrade: notes timeline API (src/lib/quoteNotes.ts) — validation, ordering, permissions, request shapes.
import { test, expect, describe } from 'bun:test';
import {
  validateNoteBody, sortNotes, buyerVisibleNoteEntries, canEditNote, relativeTime, cleanNotePatch, buildNoteInsert,
  listNotes, createNote, updateNote, softDeleteNote, restoreNote, NOTE_BODY_MAX, NOTE_COLUMNS, type QuoteNote, type NotesClient,
} from '../src/lib/quoteNotes';

const note = (id: string, over: Partial<QuoteNote> = {}): QuoteNote => ({
  id, submission_id: 's1', body: `body ${id}`, visibility: 'internal', pinned: false, author_user_id: 'u1', author_name: 'Noni',
  created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', deleted_at: null, ...over,
});

/** Records every builder call; resolves with `result`. */
function fakeClient(result: { data: unknown; error: { message: string } | null }) {
  const calls: Array<[string, ...unknown[]]> = [];
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'insert', 'update', 'eq', 'is', 'order', 'single']) q[m] = (...a: unknown[]) => { calls.push([m, ...a]); return q; };
  q.then = (res: (v: unknown) => unknown) => res(result);
  const client = { from: (t: string) => { calls.push(['from', t]); return q; } } as unknown as NotesClient;
  return { client, calls };
}

describe('rules', () => {
  test('body is trimmed, 1–4000 characters', () => {
    expect(validateNoteBody('  hi ')).toEqual({ ok: true, value: 'hi' });
    expect(validateNoteBody('   ').ok).toBe(false);
    expect(validateNoteBody(null).ok).toBe(false);
    expect(validateNoteBody('x'.repeat(NOTE_BODY_MAX)).ok).toBe(true);
    expect(validateNoteBody('x'.repeat(NOTE_BODY_MAX + 1)).ok).toBe(false);
  });
  test('stream: deleted out, pinned on top, then newest first', () => {
    const list = sortNotes([
      note('old', { created_at: '2026-12-01T09:00:00Z' }),
      note('new', { created_at: '2026-12-02T09:00:00Z' }),
      note('pin', { created_at: '2026-11-01T09:00:00Z', pinned: true }),
      note('gone', { created_at: '2026-12-03T09:00:00Z', deleted_at: '2026-12-03T10:00:00Z' }),
    ]);
    expect(list.map((n) => n.id)).toEqual(['pin', 'new', 'old']);
  });
  test('buyerVisibleNoteEntries: live buyer notes only, pinned then oldest first, no author', () => {
    const entries = buyerVisibleNoteEntries([
      note('internal', { body: 'SECRET' }),
      note('b2', { visibility: 'buyer', created_at: '2026-12-02T00:00:00Z', body: ' Second ' }),
      note('b1', { visibility: 'buyer', created_at: '2026-12-01T00:00:00Z' }),
      note('bp', { visibility: 'buyer', created_at: '2026-12-05T00:00:00Z', pinned: true }),
      note('bdel', { visibility: 'buyer', deleted_at: '2026-12-06T00:00:00Z' }),
    ]);
    expect(entries.map((e) => e.id)).toEqual(['bp', 'b1', 'b2']);
    expect(entries[2]).toEqual({ id: 'b2', body: 'Second', date: '2026-12-02T00:00:00Z' });
    expect(JSON.stringify(entries)).not.toContain('SECRET');
    expect(JSON.stringify(entries)).not.toContain('Noni');
  });
  test('canEditNote mirrors RLS', () => {
    expect(canEditNote(note('a'), 'u1', false)).toBe(true);
    expect(canEditNote(note('a'), 'u2', false)).toBe(false);
    expect(canEditNote(note('a'), 'u2', true)).toBe(true);
    expect(canEditNote(note('a', { author_user_id: null }), null, false)).toBe(false);
  });
  test('relativeTime', () => {
    const now = new Date(2026, 11, 19, 15, 0, 0);
    const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
    expect(relativeTime(ago(10_000), now)).toBe('Just now');
    expect(relativeTime(ago(5 * 60_000), now)).toBe('5 min ago');
    expect(relativeTime(ago(3 * 3_600_000), now)).toBe('3 h ago');
    expect(relativeTime(new Date(2026, 11, 18, 9).toISOString(), now)).toBe('Yesterday');
    expect(relativeTime(new Date(2026, 11, 3, 9).toISOString(), now)).toBe('Dec 3');
    expect(relativeTime(new Date(2025, 0, 3, 9).toISOString(), now)).toBe('Jan 3, 2025');
    expect(relativeTime('nope', now)).toBe('');
  });
  test('patches carry writable keys only', () => {
    expect(cleanNotePatch({ body: 'x', author_user_id: 'evil', submission_id: 'z', created_at: 'now', pinned: true, deleted_at: null, visibility: undefined }))
      .toEqual({ body: 'x', pinned: true, deleted_at: null });
    expect(buildNoteInsert('s1', 'hi', 'buyer')).toEqual({ submission_id: 's1', body: 'hi', visibility: 'buyer', pinned: false });
  });
});

describe('API request shapes', () => {
  test('listNotes: live notes of one quote, newest first', async () => {
    const { client, calls } = fakeClient({ data: [note('a'), note('b', { pinned: true })], error: null });
    const out = await listNotes(client, 's1');
    expect(out.map((n) => n.id)).toEqual(['b', 'a']);
    expect(calls).toEqual([
      ['from', 'quote_notes'], ['select', NOTE_COLUMNS], ['eq', 'submission_id', 's1'], ['is', 'deleted_at', null],
      ['order', 'created_at', { ascending: false }],
    ]);
  });
  test('createNote inserts trimmed body, never author columns', async () => {
    const { client, calls } = fakeClient({ data: note('n'), error: null });
    await createNote(client, 's1', '  Called buyer  ', 'internal');
    expect(calls[1]).toEqual(['insert', { submission_id: 's1', body: 'Called buyer', visibility: 'internal', pinned: false }]);
    expect(calls.slice(2).map((c) => c[0])).toEqual(['select', 'single']);
    await expect(createNote(client, 's1', '  ', 'internal')).rejects.toThrow('Write something first.');
  });
  test('updateNote / softDeleteNote / restoreNote', async () => {
    const { client, calls } = fakeClient({ data: note('n'), error: null });
    await updateNote(client, 'n', { body: ' edited ', pinned: true });
    expect(calls[1]).toEqual(['update', { body: 'edited', pinned: true }]);
    expect(calls[2]).toEqual(['eq', 'id', 'n']);
    calls.length = 0;
    await softDeleteNote(client, 'n', new Date('2026-12-19T00:00:00Z'));
    expect(calls[1]).toEqual(['update', { deleted_at: '2026-12-19T00:00:00.000Z' }]);
    calls.length = 0;
    await restoreNote(client, 'n');
    expect(calls[1]).toEqual(['update', { deleted_at: null }]);
  });
  test('errors surface', async () => {
    const { client } = fakeClient({ data: null, error: { message: 'new row violates row-level security' } });
    await expect(updateNote(client, 'n', { pinned: true })).rejects.toThrow('row-level security');
    await expect(listNotes(client, 's1')).rejects.toThrow('row-level security');
  });
});
