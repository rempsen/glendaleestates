// Keyboard movement for dense lists (/admin/quotes): j / ArrowDown next, k / ArrowUp previous, Home / End.
// Pure so it is testable; -1 = nothing selected. Returns null for keys it does not handle.

export type ListKey = 'next' | 'prev' | 'first' | 'last';

/** `typing`: focus is in a text field, where j / k are letters and only the arrow keys move. */
export function listKeyFor(key: string, typing: boolean): ListKey | null {
  if (key === 'ArrowDown') return 'next';
  if (key === 'ArrowUp') return 'prev';
  if (typing) return null;
  if (key === 'j') return 'next';
  if (key === 'k') return 'prev';
  if (key === 'Home') return 'first';
  if (key === 'End') return 'last';
  return null;
}

export function moveListIndex(index: number, move: ListKey, length: number): number {
  if (length <= 0) return -1;
  const at = Math.min(Math.max(index, -1), length - 1);
  switch (move) {
    case 'first': return 0;
    case 'last': return length - 1;
    case 'next': return Math.min(at + 1, length - 1);
    case 'prev': return at <= 0 ? 0 : at - 1;
  }
}
