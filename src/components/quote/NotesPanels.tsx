// Notes under the console's lines: client notes (printed) and internal notes (never printed) with the unit's basement
// notes. Basement notes live in custom_pricing and are saved only through src/lib/followUps.ts (the page passes
// `onSaveNotes`). The old JSON follow-up checklist is gone: follow-ups are tasks now (TasksPanel, follow_up_tasks,
// migration 0018); custom_pricing.followUps stays read-only for the renderers and audit.
import type { StoredLine } from '@/lib/quoteLinesReducer';
import type { FollowUp } from '@/lib/customPricing';
import type { NotesPatch } from '@/lib/followUps';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EditableCell } from '@/components/quote/LineRow';

export interface NotesPanelsProps {
  lines: StoredLine[];
  /** @deprecated Ignored. Follow-ups are tasks (TasksPanel); kept so existing callers still type-check. */
  followUps?: FollowUp[];
  basementNotes?: string;
  /** Persists basement notes; omitted → read-only. */
  onSaveNotes?: (patch: NotesPatch) => void;
  saving?: boolean;
}

const where = (l: StoredLine) => [l.location, l.label].filter(Boolean).join(' · ');

export function NotesPanels({ lines, basementNotes = '', onSaveNotes, saving = false }: NotesPanelsProps) {
  const live = lines.filter((l) => l.status !== 'removed');
  const client = live.filter((l) => l.client_note);
  const internal = live.filter((l) => l.internal_note);
  const editable = !!onSaveNotes && !saving;

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Card>
        <CardHeader className="p-3 pb-1"><CardTitle className="text-sm">Client notes (printed)</CardTitle></CardHeader>
        <CardContent className="p-3 pt-0 text-sm">
          {client.length ? (
            <ul className="space-y-1.5">
              {client.map((l) => <li key={l.id}><span className="text-xs text-muted-foreground">{where(l)}</span><br />{l.client_note}</li>)}
            </ul>
          ) : <p className="text-muted-foreground">None</p>}
        </CardContent>
      </Card>
      <Card className="border-amber-300 bg-amber-50/60 dark:bg-amber-950/30">
        <CardHeader className="p-3 pb-1">
          <CardTitle className="text-sm text-amber-900 dark:text-amber-200">Internal notes — never printed</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 p-3 pt-0 text-sm">
          {internal.length ? (
            <ul className="space-y-1.5">
              {internal.map((l) => <li key={l.id}><span className="text-xs text-muted-foreground">{where(l)}</span><br />{l.internal_note}</li>)}
            </ul>
          ) : <p className="text-muted-foreground">None</p>}
          <div>
            <p className="mb-1 text-xs font-medium text-amber-900 dark:text-amber-200">Basement notes (staff copy only)</p>
            <EditableCell
              multiline value={basementNotes} disabled={!editable} ariaLabel="Basement notes"
              onCommit={(v) => { if (onSaveNotes && v.trim() !== basementNotes.trim()) onSaveNotes({ basementNotes: v }); }}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
