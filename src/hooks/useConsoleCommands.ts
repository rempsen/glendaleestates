// Quote console context actions for the Cmd/Ctrl-K palette (src/lib/commandRegistry.ts), plus their single-key
// shortcuts. Shortcuts fire only when no field, menu or dialog has focus (like Linear / Gmail), so typing is never hijacked.
import { useEffect, useRef } from 'react';
import { ADD_NOTE_EVENT, ADD_TASK_EVENT, commandRegistry, isMacPlatform, matchesShortcut, type CommandAction } from '@/lib/commandRegistry';

export interface ConsoleCommandHandlers {
  addLine: () => void;
  openInspector: () => void;
  downloadPdf: () => void;
  downloadStaffPdf: () => void;
  /** False while lines load or the quote failed to load. */
  outputsEnabled: boolean;
  addLineEnabled: boolean;
}

export const CONSOLE_GROUP = 'This quote';

/** Busy targets where a bare letter is text, not a command. */
const TYPING = 'input, textarea, select, [contenteditable="true"], [role="combobox"], [role="menu"], [role="dialog"], [role="listbox"]';

export function useConsoleCommands(h: ConsoleCommandHandlers) {
  const ref = useRef(h);
  ref.current = h;

  useEffect(() => {
    const actions: CommandAction[] = [
      { id: 'console.add-line', title: 'Add line', shortcut: 'l', group: CONSOLE_GROUP, keywords: ['new', 'price', 'item'], run: () => ref.current.addLine(), disabled: !h.addLineEnabled },
      { id: 'console.open-inspector', title: 'Open line inspector', shortcut: 'i', group: CONSOLE_GROUP, keywords: ['details', 'edit', 'custom price'], run: () => ref.current.openInspector() },
      { id: 'console.add-note', title: 'Add note', shortcut: 'n', group: CONSOLE_GROUP, keywords: ['comment', 'timeline'], run: () => window.dispatchEvent(new CustomEvent(ADD_NOTE_EVENT)) },
      { id: 'console.add-task', title: 'Add task', shortcut: 't', group: CONSOLE_GROUP, keywords: ['follow up', 'todo', 'reminder'], run: () => window.dispatchEvent(new CustomEvent(ADD_TASK_EVENT)) },
      { id: 'console.pdf', title: 'Download PDF', shortcut: 'p', group: CONSOLE_GROUP, keywords: ['client', 'buyer', 'quote'], run: () => ref.current.downloadPdf(), disabled: !h.outputsEnabled },
      { id: 'console.pdf-staff', title: 'Download staff PDF', shortcut: 'shift+p', group: CONSOLE_GROUP, keywords: ['internal', 'staff copy'], run: () => ref.current.downloadStaffPdf(), disabled: !h.outputsEnabled },
    ];
    const off = commandRegistry.registerAll(actions);
    const mac = isMacPlatform(navigator.platform);
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.(TYPING) || document.querySelector('[role="dialog"][data-state="open"][aria-modal="true"]')) return;
      const a = actions.find((x) => x.shortcut && matchesShortcut(e, x.shortcut, mac));
      if (!a || a.disabled) return;
      e.preventDefault();
      a.run();
    };
    window.addEventListener('keydown', onKey);
    return () => { off(); window.removeEventListener('keydown', onKey); };
  }, [h.addLineEnabled, h.outputsEnabled]);
}
