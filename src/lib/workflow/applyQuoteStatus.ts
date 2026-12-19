// The one staff writer of buyer_selections.status (StatusWorkflowControl on the Submissions page and the console
// header's status menu). The machine decides the next status; this writes it with the same columns as before (status
// + the workflow timestamps still empty), now conditional on the status the user saw, so two people moving the same
// quote cannot silently overwrite each other. The row's audit trigger records the change as it always did.
import {
  nextStatus, workflowTimestampPatch, type QuoteWorkflowContext, type StaffEventType, type WorkflowTimestamps,
} from '@/lib/workflow/quoteStatusMachine';
import type { QuoteStatus } from '@/lib/quoteStatus';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = { from: (table: string) => any };

export type ApplyStatusResult =
  | { ok: true; status: QuoteStatus; patch: Partial<WorkflowTimestamps> & { status: QuoteStatus }; updatedAt: string | undefined }
  | { ok: false; reason: 'not_allowed' | 'conflict' | 'error'; message: string };

export const STATUS_CONFLICT_MESSAGE = 'Someone else changed this quote’s status — reloading.';

export async function applyStaffStatusEvent(
  client: Client,
  input: {
    submissionId: string;
    /** The raw status the user saw (null / '' = never set). */
    currentStatus: string | null | undefined;
    event: Exclude<StaffEventType, 'SEND_FOR_SIGNATURE'>;
    context: QuoteWorkflowContext;
    timestamps: Partial<WorkflowTimestamps>;
    nowIso: string;
  },
): Promise<ApplyStatusResult> {
  const to = nextStatus(input.currentStatus, { type: input.event }, input.context);
  if (!to) return { ok: false, reason: 'not_allowed', message: 'That step is not available for this quote now.' };
  const patch = { status: to, ...workflowTimestampPatch(to, input.timestamps, input.nowIso) };
  let q = client.from('buyer_selections').update(patch).eq('id', input.submissionId);
  const seen = (input.currentStatus ?? '').trim();
  q = seen ? q.eq('status', input.currentStatus) : q.or('status.is.null,status.eq.');
  const { data, error } = await q.select('updated_at').maybeSingle();
  if (error) return { ok: false, reason: 'error', message: error.message ?? String(error) };
  if (!data) return { ok: false, reason: 'conflict', message: STATUS_CONFLICT_MESSAGE };
  return { ok: true, status: to, patch, updatedAt: (data as { updated_at?: string }).updated_at ?? undefined };
}
