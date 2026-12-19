// The quote / submission status workflow (buyer_selections.status) as one XState v5 machine, so the actions a
// salesperson sees are exactly the moves the workflow allows next. Pure: no React, no Supabase.
//
//   draft ──BUYER_SUBMITTED──▶ submitted ──MARK_REVIEWED──▶ reviewed ──MARK_QUOTED*──▶ quoted ──MARK_COMPLETED──▶ completed
//                                  └────────────MARK_QUOTED*────────────────────────────▲
//   REOPEN (staff) steps back one: reviewed → submitted, quoted → reviewed, completed → quoted (confirmed).
//   SEND_FOR_SIGNATURE* (staff) keeps the status; the e-sign webhook later advances it.
//   ESIGN_SIGNED (system) moves FORWARD ONLY to esign_status_after_signed (reviewed / quoted / completed), never back.
//   * guarded: lines loaded (lineTotalsGate), quote itemised (isItemised) and complete (snapshotRefusal: nothing
//     pending / under review, every upgrade priced, GST loaded, at least one line) — the same predicates the
//     Documents panel, QuickBooks (409 "quote has unpriced lines") and the snapshot use. No pricing here.
//
// Staff events are what the console / Submissions page may trigger; system events are only ever applied by the
// buyer's submission (send-selections-email inserts 'submitted') and the esign-webhook (statusAdvancePatch). Legacy
// values outside QUOTE_STATUSES (e.g. 'in_review', 'cancelled') have no state: they are read-only with a plain label.
import { setup, transition } from 'xstate';
import {
  normalizeQuoteStatus, QUOTE_STATUSES, quoteStatusRank, type QuoteStatus,
} from '@/lib/quoteStatus';
import { parseStatusAfterSigned } from '@shared/esign/documents';
import { isItemised } from '@shared/savedSubmissionLines';
import { lineTotalsGate } from '@/lib/lineTotalsGate';
import { snapshotRefusal } from '@/lib/esignSend';
import { ITEMISE_LOCKED_REASON } from '@/lib/itemiseQuote';
import type { QuoteLine } from '@/lib/quoteLines';

// ---------------------------------------------------------------------------------------------------------------
// Context: the preconditions the guards read. Build it with quoteWorkflowContext(); never hand-roll pricing checks.

export interface QuoteWorkflowContext {
  /** Lines loaded without error (lineTotalsGate.ready). */
  linesReady: boolean;
  /** Why lines are not ready (loading / error text from lineTotalsGate), else null. */
  linesMessage: string | null;
  /** The quote has stored wizard / migration lines (isItemised). */
  itemised: boolean;
  /** Why the quote cannot be frozen / sent / quoted now (snapshotRefusal), else null. */
  quoteRefusal: string | null;
}

/** Fail-safe context: nothing known yet, so every guarded action is refused. */
export const UNKNOWN_CONTEXT: QuoteWorkflowContext = {
  linesReady: false, linesMessage: 'Loading the quote…', itemised: false, quoteRefusal: null,
};

export function quoteWorkflowContext(input: {
  loading: boolean;
  error: string | null;
  lines: readonly QuoteLine[];
  gstRate: number | null | undefined;
}): QuoteWorkflowContext {
  const gate = lineTotalsGate({ loading: input.loading, error: input.error });
  if (!gate.ready) return { linesReady: false, linesMessage: gate.message, itemised: false, quoteRefusal: null };
  return {
    linesReady: true,
    linesMessage: null,
    itemised: isItemised(input.lines),
    quoteRefusal: snapshotRefusal(input.lines, input.gstRate),
  };
}

/** Why a quote-complete action (quote, send) is refused, or null when it may run. Order: loading → itemise → refusal. */
export function quoteNotReadyReason(ctx: QuoteWorkflowContext): string | null {
  if (!ctx.linesReady) return ctx.linesMessage ?? UNKNOWN_CONTEXT.linesMessage;
  if (!ctx.itemised) return ITEMISE_LOCKED_REASON;
  return ctx.quoteRefusal;
}

// ---------------------------------------------------------------------------------------------------------------
// Events

export const STAFF_EVENTS = ['MARK_REVIEWED', 'MARK_QUOTED', 'SEND_FOR_SIGNATURE', 'MARK_COMPLETED', 'REOPEN'] as const;
export type StaffEventType = typeof STAFF_EVENTS[number];
export const SYSTEM_EVENTS = ['BUYER_SUBMITTED', 'ESIGN_SIGNED'] as const;
export type SystemEventType = typeof SYSTEM_EVENTS[number];

export type QuoteStatusEvent =
  | { type: StaffEventType }
  | { type: 'BUYER_SUBMITTED' }
  /** `target`: the raw esign_status_after_signed setting (parsed with parseStatusAfterSigned; null = leave alone). */
  | { type: 'ESIGN_SIGNED'; target: unknown };

// ---------------------------------------------------------------------------------------------------------------
// The machine

/** ESIGN_SIGNED transitions out of `from`: one guarded branch per strictly-later target. Forward-only by construction. */
const signedForward = (from: QuoteStatus) =>
  (['reviewed', 'quoted', 'completed'] as const)
    .filter((to) => quoteStatusRank(to) > quoteStatusRank(from))
    .map((to) => ({ target: to, guard: { type: 'signedTo' as const, params: { to } } }));

export const quoteStatusMachine = setup({
  types: {
    context: {} as QuoteWorkflowContext,
    events: {} as QuoteStatusEvent,
    input: {} as QuoteWorkflowContext | undefined,
  },
  guards: {
    quoteReady: ({ context }) => quoteNotReadyReason(context) === null,
    signedTo: ({ event }, params: { to: QuoteStatus }) =>
      event.type === 'ESIGN_SIGNED' && parseStatusAfterSigned(event.target) === params.to,
  },
}).createMachine({
  id: 'quoteStatus',
  initial: 'draft',
  context: ({ input }) => input ?? UNKNOWN_CONTEXT,
  states: {
    draft: {
      on: {
        BUYER_SUBMITTED: { target: 'submitted' },
        ESIGN_SIGNED: signedForward('draft'),
      },
    },
    submitted: {
      on: {
        MARK_REVIEWED: { target: 'reviewed' },
        MARK_QUOTED: { target: 'quoted', guard: 'quoteReady' },
        SEND_FOR_SIGNATURE: { target: 'submitted', guard: 'quoteReady' }, // stays; XState's can() needs a target
        ESIGN_SIGNED: signedForward('submitted'),
      },
    },
    reviewed: {
      on: {
        MARK_QUOTED: { target: 'quoted', guard: 'quoteReady' },
        SEND_FOR_SIGNATURE: { target: 'reviewed', guard: 'quoteReady' }, // stays; XState's can() needs a target
        REOPEN: { target: 'submitted' },
        ESIGN_SIGNED: signedForward('reviewed'),
      },
    },
    quoted: {
      on: {
        MARK_COMPLETED: { target: 'completed' },
        SEND_FOR_SIGNATURE: { target: 'quoted', guard: 'quoteReady' }, // stays; XState's can() needs a target
        REOPEN: { target: 'reviewed' },
        ESIGN_SIGNED: signedForward('quoted'),
      },
    },
    completed: {
      on: {
        // Change orders after signing go through the Documents panel too.
        SEND_FOR_SIGNATURE: { target: 'completed', guard: 'quoteReady' }, // stays; XState's can() needs a target
        REOPEN: { target: 'quoted' },
      },
    },
  },
});

const snapshotAt = (status: QuoteStatus, context: QuoteWorkflowContext) =>
  quoteStatusMachine.resolveState({ value: status, context });

/** True when `status`'s state node listens for `type` at all (guards aside). */
const handles = (status: QuoteStatus, type: QuoteStatusEvent['type']) =>
  Object.prototype.hasOwnProperty.call(quoteStatusMachine.states[status].config.on ?? {}, type);

// ---------------------------------------------------------------------------------------------------------------
// Pure helpers the UI uses

/**
 * The status after `event`, or null when the machine refuses or ignores it (unknown / legacy status, wrong state,
 * failed guard, or an e-sign advance that would not move forward). SEND_FOR_SIGNATURE returns the same status.
 * `context` defaults to UNKNOWN_CONTEXT (fail-safe: guarded staff actions are refused).
 */
export function nextStatus(
  status: string | null | undefined, event: QuoteStatusEvent, context: QuoteWorkflowContext = UNKNOWN_CONTEXT,
): QuoteStatus | null {
  const from = normalizeQuoteStatus(status);
  if (!from) return null;
  const snap = snapshotAt(from, context);
  if (!snap.can(event)) return null;
  const [next] = transition(quoteStatusMachine, snap, event);
  return next.value as QuoteStatus;
}

export interface StaffAction {
  event: StaffEventType;
  /** Plain words for the menu item. */
  label: string;
  /** Status after the action (the current status for Send for signature). */
  to: QuoteStatus;
  /** The guard passes now. */
  allowed: boolean;
  /** Why it is refused (shown beside the disabled item); null when allowed. */
  reason: string | null;
  /** Confirmation text for an action that is hard to undo; null = no confirmation. */
  confirm: string | null;
  /** Changes buyer_selections.status (false only for Send for signature, which opens the Documents panel). */
  writesStatus: boolean;
}

const STAFF_LABELS: Record<StaffEventType, string> = {
  MARK_REVIEWED: 'Mark as reviewed',
  MARK_QUOTED: 'Mark as quoted',
  SEND_FOR_SIGNATURE: 'Send for signature…',
  MARK_COMPLETED: 'Mark as completed',
  REOPEN: 'Reopen',
};

const reopenLabel = (to: QuoteStatus) => `Move back to ${statusLabel(to)}`;

/**
 * Staff actions the workflow offers from `status`, in menu order: every transition the state defines for a staff
 * event, with `allowed` from the machine's guards and the refusal reason. Unknown / legacy statuses → [] (read-only).
 */
export function allowedStaffActions(
  status: string | null | undefined, context: QuoteWorkflowContext = UNKNOWN_CONTEXT,
): StaffAction[] {
  const from = normalizeQuoteStatus(status);
  if (!from) return [];
  const snap = snapshotAt(from, context);
  const out: StaffAction[] = [];
  for (const type of STAFF_EVENTS) {
    if (!handles(from, type)) continue;
    const allowed = snap.can({ type });
    // The target is static per state; read it with a permissive context so a refused action still says where it goes.
    const to = nextStatus(from, { type }, { linesReady: true, linesMessage: null, itemised: true, quoteRefusal: null }) ?? from;
    out.push({
      event: type,
      label: type === 'REOPEN' ? reopenLabel(to) : STAFF_LABELS[type],
      to,
      allowed,
      reason: allowed ? null : quoteNotReadyReason(context) ?? 'Not available now',
      confirm: confirmFor(type, from, to),
      writesStatus: type !== 'SEND_FOR_SIGNATURE',
    });
  }
  return out;
}

function confirmFor(type: StaffEventType, from: QuoteStatus, to: QuoteStatus): string | null {
  if (type === 'MARK_COMPLETED') {
    return 'Mark this quote as completed? Use this only when the buyer has signed outside the portal; a signature sent from Documents completes it automatically.';
  }
  if (type === 'REOPEN' && from === 'completed') {
    return `Move this completed quote back to ${statusLabel(to)}? Signed documents stay as they are.`;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Labels and tones (DESIGN.md: plain words first; colour is secondary)

const LABELS: Record<QuoteStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  reviewed: 'Reviewed',
  quoted: 'Quoted',
  completed: 'Completed',
};

const DESCRIPTIONS: Record<QuoteStatus, string> = {
  draft: 'Started by the buyer, not submitted yet',
  submitted: 'Selections received from the buyer',
  reviewed: 'Selections checked by the office',
  quoted: 'Quote priced and ready for the buyer',
  completed: 'Signed or finalised',
};

/** Plain words for any stored value; unknown values are humanised ('in_review' → 'In review'), blank → 'Submitted'. */
export function statusLabel(status: string | null | undefined): string {
  const s = normalizeQuoteStatus(status);
  if (s) return LABELS[s];
  const words = String(status).trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function statusDescription(status: string | null | undefined): string {
  const s = normalizeQuoteStatus(status);
  return s ? DESCRIPTIONS[s] : 'Older status value — read-only here';
}

export type StatusTone = 'neutral' | 'info' | 'progress' | 'waiting' | 'done' | 'unknown';

const TONES: Record<QuoteStatus, StatusTone> = {
  draft: 'neutral',
  submitted: 'info',
  reviewed: 'progress',
  quoted: 'waiting',
  completed: 'done',
};

export function statusTone(status: string | null | undefined): StatusTone {
  const s = normalizeQuoteStatus(status);
  return s ? TONES[s] : 'unknown';
}

/** Known status values with their labels, in workflow order (filters, timelines). */
export const QUOTE_STATUS_OPTIONS: ReadonlyArray<{ value: QuoteStatus; label: string }> =
  QUOTE_STATUSES.map((value) => ({ value, label: LABELS[value] }));

// ---------------------------------------------------------------------------------------------------------------
// The write a staff transition makes (same columns StatusWorkflowControl always wrote)

export interface WorkflowTimestamps {
  reviewed_at: string | null;
  quoted_at: string | null;
  completed_at: string | null;
}

/**
 * Timestamps to stamp when moving to `to`: every workflow milestone up to `to` that is still empty. Moving back
 * (Reopen) stamps nothing and clears nothing, as before.
 */
export function workflowTimestampPatch(
  to: QuoteStatus, current: Partial<WorkflowTimestamps>, nowIso: string,
): Partial<WorkflowTimestamps> {
  const rank = quoteStatusRank(to);
  const patch: Partial<WorkflowTimestamps> = {};
  if (rank >= quoteStatusRank('reviewed') && !current.reviewed_at) patch.reviewed_at = nowIso;
  if (rank >= quoteStatusRank('quoted') && !current.quoted_at) patch.quoted_at = nowIso;
  if (rank >= quoteStatusRank('completed') && !current.completed_at) patch.completed_at = nowIso;
  return patch;
}
