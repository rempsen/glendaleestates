// One console section (spec §6.10 order): its lines and its Add-line menu.
import type { ReactNode } from 'react';
import type { LineStatus, Section } from '@/lib/quoteLines';
import type { LinePatch, StoredLine } from '@/lib/quoteLinesReducer';
import { SECTION_LABELS, type PresetPerson } from '@/lib/addLinePresets';
import { LineRow } from '@/components/quote/LineRow';
import { sectionAnchor } from '@/components/quote/consoleCells';
import type { LineReview } from '@/lib/myQuoteModel';

export interface SectionGroupProps {
  section: Section;
  /** This section's lines in display order, `removed` already filtered out. */
  lines: StoredLine[];
  people: PresetPerson[];
  onPatch: (id: string, patch: LinePatch) => void;
  onStatusChange: (line: StoredLine, to: LineStatus) => void;
  onRemove: (line: StoredLine) => void;
  onMove: (line: StoredLine, dir: -1 | 1) => void;
  addMenu: ReactNode;
  /** Latest buyer response per line id. */
  reviews?: Map<string, LineReview>;
  /** Opens the line inspector for a line. */
  onOpen?: (line: StoredLine) => void;
  /** Line currently open in the inspector. */
  selectedId?: string | null;
}

export function SectionGroup({ section, lines, people, onPatch, onStatusChange, onRemove, onMove, addMenu, reviews, onOpen, selectedId }: SectionGroupProps) {
  return (
    <section id={sectionAnchor(section)} aria-labelledby={`${sectionAnchor(section)}-h`} className="scroll-mt-4 rounded-lg border border-border bg-card px-3 pb-3 pt-2.5">
      <div className="mb-2 flex min-h-9 items-center justify-between gap-2">
        <h2 id={`${sectionAnchor(section)}-h`} className="flex items-baseline gap-2 text-sm font-semibold">
          {SECTION_LABELS[section]}
          <span className="text-xs font-normal tabular-nums text-muted-foreground">{lines.length ? `${lines.length} line${lines.length === 1 ? '' : 's'}` : ''}</span>
        </h2>
        {addMenu}
      </div>
      {lines.length === 0 && (
        <p className="rounded-md border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
          No lines in {SECTION_LABELS[section]} yet. Use Add line to price one.
        </p>
      )}
      {lines.length > 0 && (
        <ul className="space-y-1.5">
          {lines.map((l, i) => (
            <LineRow
              key={l.id}
              line={l}
              people={people}
              onPatch={(p) => onPatch(l.id, p)}
              onStatusChange={(to) => onStatusChange(l, to)}
              onRemove={() => onRemove(l)}
              onMove={(dir) => onMove(l, dir)}
              canMoveUp={i > 0}
              canMoveDown={i < lines.length - 1}
              review={reviews?.get(l.id)}
              onOpen={onOpen ? () => onOpen(l) : undefined}
              selected={selectedId === l.id}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
