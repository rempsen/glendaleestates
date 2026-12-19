// Tiny command registry for the Cmd/Ctrl-K palette (src/components/CommandPalette.tsx). Pages register context
// actions while mounted (the quote console: Add line, Open line inspector, Add note, Add task, PDFs) and unregister
// on unmount. Pure store with subscribe(); no React, no DOM — scripts/command-registry.test.ts covers it.

export interface CommandAction {
  /** Stable id; registering the same id again replaces the earlier action. */
  id: string;
  title: string;
  /** e.g. 'mod+enter', 'mod+shift+n', 'n'. Shown in the palette; the page owns the actual key handling. */
  shortcut?: string;
  /** Palette group heading; defaults to 'Actions'. */
  group?: string;
  /** Extra words the palette search should match. */
  keywords?: string[];
  disabled?: boolean;
  run: () => void;
}

export interface CommandRegistry {
  register(action: CommandAction): () => void;
  registerAll(actions: readonly CommandAction[]): () => void;
  unregister(id: string): void;
  list(): CommandAction[];
  get(id: string): CommandAction | undefined;
  /** Runs an enabled action by id; false when it is missing or disabled. */
  run(id: string): boolean;
  subscribe(listener: () => void): () => void;
}

export function createCommandRegistry(): CommandRegistry {
  let actions: CommandAction[] = [];
  const listeners = new Set<() => void>();
  const emit = () => { for (const l of [...listeners]) l(); };

  const unregister = (id: string) => {
    const next = actions.filter((a) => a.id !== id);
    if (next.length !== actions.length) { actions = next; emit(); }
  };
  const register = (action: CommandAction) => {
    const i = actions.findIndex((a) => a.id === action.id);
    actions = i < 0 ? [...actions, action] : actions.map((a, j) => (j === i ? action : a));
    emit();
    // Only remove what this call registered (a later re-registration under the same id survives).
    return () => { if (actions.some((a) => a === action)) unregister(action.id); };
  };
  return {
    register,
    registerAll(list) {
      const offs = list.map(register);
      return () => offs.forEach((off) => off());
    },
    unregister,
    list: () => actions,
    get: (id) => actions.find((a) => a.id === id),
    run(id) {
      const a = actions.find((x) => x.id === id);
      if (!a || a.disabled) return false;
      a.run();
      return true;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/** The app-wide registry the palette reads. */
export const commandRegistry = createCommandRegistry();

/** Groups in first-seen order. */
export function groupActions(actions: readonly CommandAction[]): Array<{ group: string; actions: CommandAction[] }> {
  const out: Array<{ group: string; actions: CommandAction[] }> = [];
  for (const a of actions) {
    const g = a.group ?? 'Actions';
    let bucket = out.find((x) => x.group === g);
    if (!bucket) { bucket = { group: g, actions: [] }; out.push(bucket); }
    bucket.actions.push(a);
  }
  return out;
}

const MAC_KEYS: Record<string, string> = { mod: '⌘', shift: '⇧', alt: '⌥', ctrl: '⌃', enter: '↵', escape: 'Esc', up: '↑', down: '↓' };
const PC_KEYS: Record<string, string> = { mod: 'Ctrl', shift: 'Shift', alt: 'Alt', ctrl: 'Ctrl', enter: 'Enter', escape: 'Esc', up: '↑', down: '↓' };

/** 'mod+shift+k' → ['⌘', '⇧', 'K'] on a Mac, ['Ctrl', 'Shift', 'K'] elsewhere. */
export function shortcutKeys(shortcut: string, mac: boolean): string[] {
  const map = mac ? MAC_KEYS : PC_KEYS;
  return shortcut.split('+').filter(Boolean).map((k) => map[k.toLowerCase()] ?? (k.length === 1 ? k.toUpperCase() : k));
}

export interface KeyLike { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }

/** True when the event is exactly the shortcut ('mod' = ⌘ on a Mac, Ctrl elsewhere). */
export function matchesShortcut(e: KeyLike, shortcut: string, mac: boolean): boolean {
  const parts = shortcut.toLowerCase().split('+');
  const key = parts[parts.length - 1];
  const want = new Set(parts.slice(0, -1));
  const mod = mac ? e.metaKey : e.ctrlKey;
  if (want.has('mod') !== mod) return false;
  if (want.has('shift') !== e.shiftKey || want.has('alt') !== e.altKey) return false;
  if (mac && !want.has('ctrl') && e.ctrlKey) return false;
  if (!mac && e.metaKey) return false;
  return e.key.toLowerCase() === key || (key === 'enter' && e.key === 'Enter');
}

export const isMacPlatform = (platform: string | undefined | null): boolean => /mac|iphone|ipad|ipod/i.test(platform ?? '');

/** Window event the tasks panel listens for (Add task from the palette). */
export const ADD_TASK_EVENT = 'console:add-task';
/** Window event the notes timeline listens for (Add note from the palette or its shortcut). */
export const ADD_NOTE_EVENT = 'console:add-note';

/** Every query word starts a word of the text, case-insensitive ("down pdf" matches "Download staff PDF"). */
export function textMatches(texts: ReadonlyArray<string | null | undefined>, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = texts.filter(Boolean).join(' ').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return words.every((w) => hay.some((h) => h.startsWith(w)));
}

export const actionMatches = (a: CommandAction, query: string): boolean => textMatches([a.title, ...(a.keywords ?? [])], query);
