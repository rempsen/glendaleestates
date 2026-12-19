// Buyer-visible follow-up tasks for the buyer PDF / Word "open questions" list (to be wired by the lead; this module
// does not touch any renderer). A task reaches a buyer document only when staff ticked "Show client" AND it still
// needs an answer (open / waiting on buyer / waiting on office). Only the title is exposed: details, assignee, due
// date, priority and the linked quote line are internal and never leave this function.
import { isActiveStatus } from '@shared/taskDates';

export interface BuyerVisibleTaskInput { title: string | null | undefined; status: string; client_visible: boolean | null | undefined; created_at?: string | null }

/** Titles of client-visible, still-open tasks, trimmed, de-duplicated, oldest first. */
export function buyerVisibleOpenTaskTitles(tasks: readonly BuyerVisibleTaskInput[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const sorted = [...tasks].sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''));
  for (const t of sorted) {
    if (t.client_visible !== true || !isActiveStatus(t.status)) continue;
    const title = (t.title ?? '').replace(/\s+/g, ' ').trim();
    if (!title || seen.has(title)) continue;
    seen.add(title);
    out.push(title);
  }
  return out;
}
