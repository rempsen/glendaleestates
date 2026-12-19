// The PDF document model (pure: selections + quote lines in, everything the page prints out). SelectionDocument.tsx
// only lays this model out, so every rule that matters — what a buyer may see, which totals print, how dates read —
// is tested here without rendering (scripts/pdf-model.test.ts).
//
// No arithmetic: rows and totals come from buildLineRows (the shared line renderer does the sums). Buyer copies build rows with
// buyerView=true, so internal notes and hidden lines never enter a buyer model; staff copies append internal pages
// after all buyer-safe content (AGENTS.md rule 1).
import type { QuoteLine } from '@/lib/quoteLines';
import { buildLineRows, INTERNAL_NOTES_HEADING, type LineRow } from '@/lib/lineRenderRows';
import { areaNoteLabel, clientNoteEntries, clientNoteSourceFromSelections } from '@/lib/clientNotes';
import type { AreaNote } from '@/lib/areaNotes';
import { buildHomeDetailRows, buyerOpenQuestions, type BuyerSelections } from './selections';
import { swatchFor } from './swatches';

export type PdfDocumentKind = 'summary' | 'quote_for_signature' | 'signed' | 'preview';

export const DOCUMENT_TITLES: Record<PdfDocumentKind, string> = {
  summary: 'Selections Summary',
  quote_for_signature: 'Quote for Signature',
  signed: 'Signed Selections',
  preview: 'Selection Preview',
};

export const PDF_TIME_ZONE = 'America/Winnipeg';
export const BRAND_LINE = 'BMD Materials · Glendale Estates';
export const STAFF_BAND_TEXT = 'Internal — staff only';
export const INCLUDED_TEXT = 'Included';
export const LOGO_PATH = '/images/bmd-logo-pdf.png';

/** Staff-only record (the Office Record block of the staff copy). Never passed for buyer-facing PDFs. */
export interface PdfStaffRecord {
  submittedAt?: string | null; status?: string | null; adminNotes?: string | null; salesComments?: string | null;
  areaInternalNotes?: AreaNote[];
}

export interface PdfModelInput {
  selections: BuyerSelections;
  quote: { lines: QuoteLine[]; gstRate: number };
  kind: PdfDocumentKind;
  /** Open questions for the "To be confirmed" section. Injectable; defaults to the client-visible follow-ups. */
  openQuestions?: string[];
  /** Notes staff marked "Visible to buyer" (quote_notes via buyerVisibleNoteEntries): body + timestamp only, no author. */
  teamNotes?: { body: string; date: string }[];
  quoteVersion?: number | null;
  /** Right-hand footer text, e.g. "Quote version 3 — for signature". Defaults per kind. */
  footerNote?: string;
  /** When set, the staff copy: all lines plus the internal pages. */
  staff?: PdfStaffRecord | null;
  /** Staff copy only: e.g. lines generated from selections because none are stored yet. */
  sourceNote?: string;
  /** Defaults to now. */
  preparedAt?: Date;
}

export interface PdfField { label: string; value: string }
export interface PdfRow {
  key: string;
  item: string;
  /** "Product — colour" exactly as buildLineRows prints it ('' when the line has none). */
  product: string;
  /** Buyer-visible client note under the line. */
  note: string | null;
  /** Quantity × unit price for priced rows, e.g. "1,150 sq ft × $8.80". */
  detail: string | null;
  /** "Included" or the printed amount ("$1,504.00", "Pending"). */
  amount: string;
  included: boolean;
  /** A small word under the amount: Provisional, Under review, Deferred. */
  caption: string | null;
  /** Public path of a swatch thumbnail, or null. */
  swatch: string | null;
  /** To-be-confirmed rows carry their location (they are not grouped by room). */
  location?: string;
}
export interface PdfRoom { name: string; rows: PdfRow[] }
export interface PdfTotalRow { label: string; amountText: string; emphasis: 'normal' | 'subtotal' | 'total' }
export interface PdfInternal {
  officeRecord: PdfField[];
  lineNotesHeading: string;
  lineNotes: PdfField[];
  sourceNote: string | null;
}

export interface PdfModel {
  kind: PdfDocumentKind;
  title: string;
  fileName: string;
  header: { brand: string; context: string; logo: string };
  footer: { left: string; right: string };
  summary: PdfField[];
  totals: { rows: PdfTotalRow[]; totalText: string; hasCharges: boolean; note: string | null };
  rooms: PdfRoom[];
  toBeConfirmed: { rows: PdfRow[]; questions: string[] };
  notes: PdfField[];
  /** Upgrade interests the buyer ticked (the team follows up with pricing). */
  interests: string[];
  signature: { heading: string; statements: string[]; signers: string[] } | null;
  internal: PdfInternal | null;
}

// ---------- dates ----------

const longParts = (d: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('day')} ${get('month')} ${get('year')}`;
};

/** "19 December 2026" for an instant, in America/Winnipeg. */
export function formatLongDate(d: Date, timeZone = PDF_TIME_ZONE): string {
  return longParts(d, timeZone);
}

/**
 * A stored date: "2027-05-01" is a calendar date (never shifted by time zone); a timestamp is shown in Winnipeg time;
 * anything unparseable is printed as typed so a malformed value is still visible, never silently changed.
 */
export function formatStoredDate(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim();
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (m) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCMonth() === +m[2] - 1) return longParts(d, 'UTC');
    return v;
  }
  if (!/^\d{4}-\d{2}-\d{2}T/.test(v)) return v;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : longParts(d, PDF_TIME_ZONE);
}

/** "19 December 2026 at 2:05 p.m." in Winnipeg time; unparseable values as typed. */
export function formatStoredDateTime(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim();
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  const time = new Intl.DateTimeFormat('en-CA', { timeZone: PDF_TIME_ZONE, hour: 'numeric', minute: '2-digit' }).format(d);
  return `${longParts(d, PDF_TIME_ZONE)} at ${time}`;
}

// ---------- rows ----------

const PROVISIONAL = /\s*\(provisional\)$/;
const isUnitQty = (qty: string) => /[a-z]/i.test(qty);

function detailOf(r: LineRow): string | null {
  if (r.qty && r.unitPrice) return `${r.qty} × ${r.unitPrice}`;
  if (r.qty && isUnitQty(r.qty)) return r.qty;
  return null;
}

function toPdfRow(r: LineRow, kind: 'included' | 'counted' | 'tbc'): PdfRow {
  const provisional = PROVISIONAL.test(r.status);
  const base = r.status.replace(PROVISIONAL, '');
  const caption = kind === 'tbc'
    ? [base === 'Pending' ? null : base, provisional ? 'Provisional' : null].filter(Boolean).join(' · ') || null
    : provisional ? 'Provisional' : null;
  return {
    key: r.key, item: r.item, product: r.product, note: r.clientNote,
    detail: kind === 'included' ? null : detailOf(r),
    amount: kind === 'included' ? INCLUDED_TEXT : r.amount,
    included: kind === 'included', caption, swatch: swatchFor(r.product),
    ...(kind === 'tbc' ? { location: r.location } : {}),
  };
}

const GENERAL_ROOM = 'General';

/** Rooms in first-appearance order (included lines first, then counted upgrades); within a room, included first. */
function groupRooms(included: LineRow[], counted: LineRow[]): PdfRoom[] {
  const rooms = new Map<string, PdfRow[]>();
  const push = (r: LineRow, kind: 'included' | 'counted') => {
    const name = r.location || GENERAL_ROOM;
    if (!rooms.has(name)) rooms.set(name, []);
    rooms.get(name)!.push(toPdfRow(r, kind));
  };
  included.forEach((r) => push(r, 'included'));
  counted.forEach((r) => push(r, 'counted'));
  return [...rooms].map(([name, rows]) => ({ name, rows }));
}

// ---------- model ----------

const fullName = (s: BuyerSelections) => `${s.firstName ?? ''} ${s.lastName ?? ''}`.trim();

const defaultFooter = (kind: PdfDocumentKind, version: number | null | undefined) => ({
  preview: 'Preview — not a final submission',
  summary: 'Selections summary',
  quote_for_signature: version != null ? `Quote version ${version} — for signature` : 'Quote for signature',
  signed: version != null ? `Signed copy — quote version ${version}` : 'Signed copy',
}[kind]);

export function buildPdfModel(input: PdfModelInput): PdfModel {
  const { selections: s, quote, kind, staff } = input;
  const buyerView = !staff;
  const lines = buildLineRows(quote.lines, { buyerView, gstRate: quote.gstRate });
  const title = DOCUMENT_TITLES[kind];
  const unit = s.unitNumber ? `Unit ${s.unitNumber}` : 'Unit not set';
  const version = input.quoteVersion ?? null;

  // Summary block (page 1): identity and home details. Phone comes from buildHomeDetailRows (shared with Word).
  const summary: PdfField[] = [
    { label: 'Prepared for', value: fullName(s) || '—' },
    { label: 'Home', value: `${unit}, Glendale Estates` },
  ];
  const possession = formatStoredDate(s.estimatedPossessionDate);
  if (possession) summary.push({ label: 'Estimated possession', value: possession });
  summary.push({ label: 'Prepared', value: formatLongDate(input.preparedAt ?? new Date()) });
  if (version != null) summary.push({ label: 'Quote version', value: `Version ${version}` });
  if (s.email) summary.push({ label: 'Email', value: s.email });
  for (const [label, value] of buildHomeDetailRows(s)) summary.push({ label, value });

  // Totals card: buildLineRows(...).totals only.
  const rows: PdfTotalRow[] = lines.totals.rows.map((r) => ({
    label: r.label === 'Total' ? 'Total incl. GST' : r.label,
    amountText: r.amountText,
    emphasis: r.label === 'Total' ? 'total' : r.label === 'Subtotal' ? 'subtotal' : 'normal',
  }));
  const totalText = lines.totals.rows.find((r) => r.label === 'Total')!.amountText;

  const openQuestions = (input.openQuestions ?? buyerOpenQuestions(s)).map((q) => q.trim()).filter(Boolean);
  const tbcRows = lines.notInTotal.map((r) => toPdfRow(r, 'tbc'));
  const hasTbc = tbcRows.length > 0 || openQuestions.length > 0;

  const counted = lines.upgrades.bySection.flatMap((g) => g.rows);
  const notes = clientNoteEntries(clientNoteSourceFromSelections(s)).map((e) => ({ label: e.label, value: e.text }));
  for (const n of input.teamNotes ?? []) {
    const body = n.body.trim();
    if (!body) continue;
    const when = formatStoredDate(n.date);
    notes.push({ label: when ? `From the BMD team · ${when}` : 'From the BMD team', value: body });
  }

  const interests = Object.entries(s.upgradeInterests || {}).filter(([, v]) => v)
    .map(([key]) => key.replace('-', ' ')).map((t) => t.charAt(0).toUpperCase() + t.slice(1));

  const signature = kind === 'quote_for_signature' || kind === 'signed' ? {
    heading: 'Acknowledgement',
    statements: [
      `I have reviewed the selections and upgrade prices in this quote${version != null ? ` (version ${version})` : ''} and confirm they are correct.`,
      lines.totals.total > 0 ? `The upgrades total ${totalText}, including GST.` : 'There are no upgrade charges: every selection is included in the purchase price.',
      ...(hasTbc ? ['Items listed under “To be confirmed” are not part of this total and will be confirmed with me separately.'] : []),
      kind === 'signed' ? 'Signed electronically; the signature record follows this document.' : 'My signature is collected electronically on the page that follows.',
    ],
    signers: [fullName(s)].filter(Boolean),
  } : null;

  let internal: PdfInternal | null = null;
  if (staff) {
    // Mirrors the jsPDF staff copy's Office Record and internal-notes block, labels unchanged.
    const officeRecord: PdfField[] = [
      { label: 'Submitted', value: formatStoredDateTime(staff.submittedAt) ?? '—' },
      { label: 'Status', value: staff.status || '—' },
      { label: 'Admin Notes', value: staff.salesComments?.trim() || '—' },
    ];
    if (staff.adminNotes?.trim()) officeRecord.push({ label: 'Internal Notes', value: staff.adminNotes.trim() });
    (staff.areaInternalNotes || []).forEach((n) =>
      officeRecord.push({ label: `${areaNoteLabel(n.areaId, n.index).replace('Area Upgrade — ', '')} (internal note)`, value: n.text }));
    internal = {
      officeRecord,
      lineNotesHeading: INTERNAL_NOTES_HEADING,
      lineNotes: lines.internalNotes.map((n) => ({ label: [n.location, n.item].filter(Boolean).join(' — '), value: n.note })),
      sourceNote: input.sourceNote || null,
    };
  }

  return {
    kind, title,
    fileName: `Unit-${s.unitNumber || 'Preview'}-Selections.pdf`,
    header: { brand: 'BMD Materials', context: `Glendale Estates · ${unit}`, logo: LOGO_PATH },
    footer: { left: staff ? `${BRAND_LINE} · Staff copy` : BRAND_LINE, right: input.footerNote || defaultFooter(kind, version) },
    summary,
    totals: {
      rows, totalText, hasCharges: lines.totals.total > 0,
      note: hasTbc ? 'Excludes the items listed under “To be confirmed”.' : null,
    },
    rooms: groupRooms(lines.standard, counted),
    toBeConfirmed: { rows: tbcRows, questions: openQuestions },
    notes,
    interests,
    signature,
    internal,
  };
}
