// The designed PDF (src/lib/pdf): buildPdfModel is the whole content of every buyer / staff PDF, so the rules live
// here — titles per kind, totals straight from buildLineRows, no internal note in any buyer model, open questions,
// Winnipeg long dates, the explicit swatch table and the staff pages. Rendering is covered in renderer-lines-parity.
import { test, expect, describe } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import liveSubmissions from './fixtures/live-submissions.json';
import pricingSnapshot from './fixtures/pricing-snapshot.json';
import type { PricingSnapshot } from './lib/fixturePricing';
import { buildGenerateInputFromRow, pricingFromRows, type SubmissionRow } from './lib/generateInputFromRow';
import { generateQuoteLines, type QuoteLine } from '../supabase/functions/_shared/quoteLines.ts';
import { buildLineRows, INTERNAL_NOTES_HEADING } from '../src/lib/lineRenderRows';
import { toBuyerPdfSelections } from '../src/lib/buyerPdfSelections';
import {
  buildPdfModel, DOCUMENT_TITLES, formatLongDate, formatStoredDate, formatStoredDateTime, INCLUDED_TEXT,
  type PdfDocumentKind, type PdfModelInput,
} from '../src/lib/pdf/model';
import { swatchFor, SWATCH_TABLE, PREMIUM_SWATCHES } from '../src/lib/pdf/swatches';
import type { Tables } from '../src/integrations/supabase/types';

const pricing = pricingFromRows(pricingSnapshot as unknown as PricingSnapshot);
const rows = liveSubmissions as unknown as SubmissionRow[];
const GST = pricing.gstRate;
const ROOT = join(import.meta.dir, '..');

const line = (over: Partial<QuoteLine>): QuoteLine => ({
  sort_order: 10, section: 'flooring', location: 'Kitchen', label: 'Test line', unit: 'flat', pricing_mode: 'manual',
  status: 'upgrade', client_visible: true, source: 'office', provisional: false, amount: 100, ...over,
});
const sel = (over: Record<string, unknown> = {}) =>
  ({ unitNumber: '31', firstName: 'Avery', lastName: 'Lind', email: 'a@example.com', phoneNumber: '', estimatedPossessionDate: '',
    upgradeInterests: {}, areaUpgrades: [], ...over }) as never;
const model = (over: Partial<PdfModelInput> = {}) =>
  buildPdfModel({ selections: sel(), quote: { lines: [line({})], gstRate: GST }, kind: 'summary', preparedAt: new Date('2026-12-19T18:00:00Z'), ...over });
const rowFixture = (u: string) => rows.find((r) => r.unit_number === u)!;

describe('document kind → title', () => {
  test('each kind has its own title; preview is the only "Selection Preview"', () => {
    expect(DOCUMENT_TITLES).toEqual({
      summary: 'Selections Summary', quote_for_signature: 'Quote for Signature', signed: 'Signed Selections', preview: 'Selection Preview',
    });
    for (const kind of Object.keys(DOCUMENT_TITLES) as PdfDocumentKind[]) expect(model({ kind }).title).toBe(DOCUMENT_TITLES[kind]);
  });
  test('footer defaults per kind; an explicit footer note wins', () => {
    expect(model({ kind: 'quote_for_signature', quoteVersion: 3 }).footer.right).toBe('Quote version 3 — for signature');
    expect(model({ kind: 'preview' }).footer.right).toBe('Preview — not a final submission');
    expect(model({ footerNote: 'Live quote — submitted' }).footer.right).toBe('Live quote — submitted');
  });
  test('only quote_for_signature and signed carry the acknowledgement block', () => {
    expect(model({ kind: 'summary' }).signature).toBeNull();
    expect(model({ kind: 'preview' }).signature).toBeNull();
    const sig = model({ kind: 'quote_for_signature', quoteVersion: 2 }).signature!;
    expect(sig.heading).toBe('Acknowledgement');
    expect(sig.statements.join(' ')).toContain('(version 2)');
    expect(sig.signers).toEqual(['Avery Lind']);
    expect(model({ kind: 'signed' }).signature).not.toBeNull();
  });
});

describe('totals come straight from buildLineRows(...).totals', () => {
  for (const row of rows) {
    test(`Unit ${row.unit_number}`, () => {
      const lines = generateQuoteLines(buildGenerateInputFromRow(row, pricing));
      const ref = buildLineRows(lines, { buyerView: true, gstRate: GST }).totals;
      const m = buildPdfModel({ selections: toBuyerPdfSelections(row as unknown as Tables<'buyer_selections'>), quote: { lines, gstRate: GST }, kind: 'summary' });
      expect(m.totals.rows.map((r) => r.amountText)).toEqual(ref.rows.map((r) => r.amountText));
      expect(m.totals.rows.map((r) => r.label)).toEqual(['Upgrades', 'Window coverings', 'Subtotal', 'GST 5%', 'Total incl. GST']);
      expect(m.totals.totalText).toBe(ref.rows.find((r) => r.label === 'Total')!.amountText);
      // Every counted line appears exactly once in the rooms, with its printed amount.
      const counted = buildLineRows(lines, { buyerView: true, gstRate: GST }).upgrades.bySection.flatMap((g) => g.rows);
      const printed = m.rooms.flatMap((r) => r.rows).filter((r) => !r.included);
      expect(printed.map((r) => r.amount).sort()).toEqual(counted.map((r) => r.amount).sort());
    });
  }
  test('the model module does no arithmetic of its own', () => {
    const src = readFileSync(join(ROOT, 'src/lib/pdf/model.ts'), 'utf8');
    for (const bad of ['sumQuoteLines', 'reduce(', 'gstRate *', '* 1.05', 'markup']) expect(`${bad}: ${src.includes(bad)}`).toBe(`${bad}: false`);
  });
});

describe('buyer models never carry internal content', () => {
  const lines = [
    line({ label: 'Shown', client_note: 'Matte finish please', internal_note: 'SECRET-INTERNAL-NOTE' }),
    line({ label: 'HIDDEN-LINE', client_visible: false, status: 'under_review', amount: 50 }),
    line({ label: 'GONE-LINE', status: 'removed', amount: 75 }),
  ];
  const selections = sel({
    salesComments: 'PRIVATE-SALES',
    customPricing: { followUps: [{ id: '1', text: 'PRIVATE-FOLLOWUP', clientVisible: false }, { id: '2', text: 'Shown question', clientVisible: true }] },
  });
  for (const kind of ['summary', 'quote_for_signature', 'signed', 'preview'] as PdfDocumentKind[]) {
    test(kind, () => {
      const m = buildPdfModel({ selections, quote: { lines, gstRate: GST }, kind, sourceNote: 'Generated from selections (not yet itemised)' });
      const json = JSON.stringify(m);
      for (const bad of ['SECRET-INTERNAL-NOTE', 'HIDDEN-LINE', 'GONE-LINE', 'PRIVATE-SALES', 'PRIVATE-FOLLOWUP', INTERNAL_NOTES_HEADING, 'not yet itemised', 'Office Record']) {
        expect(`${kind}: ${json.includes(bad) ? bad : ''}`).toBe(`${kind}: `);
      }
      expect(m.internal).toBeNull();
      expect(json).toContain('Matte finish please');
      expect(m.toBeConfirmed.questions).toEqual(['Shown question']);
    });
  }
  test('staff copy: hidden line in the rooms, internal pages mirror the jsPDF staff copy', () => {
    const m = buildPdfModel({
      selections, quote: { lines, gstRate: GST }, kind: 'summary', sourceNote: 'Generated from selections (not yet itemised)',
      staff: { submittedAt: '2026-04-29T22:49:53Z', status: 'submitted', salesComments: 'Sales note', adminNotes: 'Admin note',
        areaInternalNotes: [{ areaId: 'kitchen', index: 0, text: 'Area secret' }] },
    });
    expect(m.toBeConfirmed.rows.some((r) => r.item === 'HIDDEN-LINE')).toBe(true);
    expect(m.internal!.officeRecord.map((f) => f.label)).toEqual(['Submitted', 'Status', 'Admin Notes', 'Internal Notes', expect.stringContaining('(internal note)')]);
    expect(m.internal!.officeRecord[0].value).toBe('29 April 2026 at 5:49 p.m.');
    expect(m.internal!.officeRecord[2].value).toBe('Sales note');
    expect(m.internal!.lineNotesHeading).toBe(INTERNAL_NOTES_HEADING);
    expect(m.internal!.lineNotes).toEqual([{ label: 'Kitchen — Shown', value: 'SECRET-INTERNAL-NOTE' }]);
    expect(m.internal!.sourceNote).toBe('Generated from selections (not yet itemised)');
    // Internal notes never leak into the buyer-safe rows of the staff copy either.
    expect(JSON.stringify(m.rooms).includes('SECRET-INTERNAL-NOTE')).toBe(false);
  });
});

describe('to be confirmed', () => {
  test('not-in-total lines and injected open questions; Pending stays Pending', () => {
    const m = model({
      quote: { lines: [line({}), line({ label: 'Awaiting', status: 'pending', amount: null }), line({ label: 'Later', status: 'deferred', amount: 300, location: 'Basement' })], gstRate: GST },
      openQuestions: ['  Confirm the den shelving  ', '', 'Choose the grout'],
    });
    expect(m.toBeConfirmed.rows.map((r) => [r.location, r.item, r.amount, r.caption])).toEqual([
      ['Kitchen', 'Awaiting', 'Pending', null], ['Basement', 'Later', '$300.00', 'Deferred'],
    ]);
    expect(m.toBeConfirmed.questions).toEqual(['Confirm the den shelving', 'Choose the grout']);
    expect(m.totals.note).toContain('To be confirmed');
  });
  test('open questions default to the client-visible, not-done follow-ups', () => {
    const m = model({ selections: sel({ customPricing: { followUps: [
      { id: 'a', text: 'Visible', clientVisible: true }, { id: 'b', text: 'Done', clientVisible: true, done: true }, { id: 'c', text: 'Hidden', clientVisible: false },
    ] } }) });
    expect(m.toBeConfirmed.questions).toEqual(['Visible']);
  });
  test('no pending items: no totals note', () => expect(model().totals.note).toBeNull());
});

describe('rooms', () => {
  test('grouped by location in first-appearance order; included rows print "Included"', () => {
    const m = model({ quote: { lines: [
      line({ section: 'standard', status: 'included', amount: 0, location: 'Kitchen', label: 'Backsplash', product_name: '3×8 subway tile' }),
      line({ section: 'standard', status: 'included', amount: 0, location: 'Main Living', label: 'Flooring', product_name: 'XL Flooring LVP', product_colour: 'Cortland', provisional: true }),
      line({ location: 'Kitchen', label: 'Custom grout', amount: 120, quantity: 2, unit: 'each', unit_price: 60 }),
      line({ location: '', label: 'Whole home', amount: 10 }),
    ], gstRate: GST } });
    expect(m.rooms.map((r) => r.name)).toEqual(['Kitchen', 'Main Living', 'General']);
    expect(m.rooms[0].rows.map((r) => [r.item, r.amount, r.included])).toEqual([['Backsplash', INCLUDED_TEXT, true], ['Custom grout', '$120.00', false]]);
    expect(m.rooms[0].rows[1].detail).toBe('2 × $60.00');
    expect(m.rooms[1].rows[0]).toMatchObject({ product: 'XL Flooring LVP — Cortland', caption: 'Provisional', swatch: '/swatches/pdf/xl-cortland.jpg' });
    expect(JSON.stringify(m.rooms).includes('$0.00')).toBe(false);
  });
});

describe('dates (en-CA long form, America/Winnipeg)', () => {
  test('prepared date is the Winnipeg calendar day', () => {
    expect(formatLongDate(new Date('2026-12-19T18:00:00Z'))).toBe('19 December 2026');
    expect(formatLongDate(new Date('2026-12-20T03:00:00Z'))).toBe('19 December 2026'); // 9 pm in Winnipeg
    expect(model().summary.find((f) => f.label === 'Prepared')!.value).toBe('19 December 2026');
  });
  test('a date-only possession date is never shifted a day; malformed values print as typed', () => {
    expect(formatStoredDate('2027-05-01')).toBe('1 May 2027');
    expect(formatStoredDate('202705-05-01')).toBe('202705-05-01');
    expect(formatStoredDate('2027-02-30')).toBe('2027-02-30');
    expect(formatStoredDate('')).toBeNull();
    expect(formatStoredDateTime('2026-04-29T22:49:53Z')).toBe('29 April 2026 at 5:49 p.m.');
    const m = model({ selections: sel({ estimatedPossessionDate: '2027-06-01' }) });
    expect(m.summary.find((f) => f.label === 'Estimated possession')!.value).toBe('1 June 2027');
  });
  test('quote version appears in the summary when known', () => {
    expect(model({ quoteVersion: 4 }).summary.find((f) => f.label === 'Quote version')!.value).toBe('Version 4');
    expect(model().summary.some((f) => f.label === 'Quote version')).toBe(false);
  });
});

describe('notes and interests', () => {
  test('"Your notes" are clientNoteEntries (labels and order)', () => {
    const m = model({ selections: sel({ lvpComments: 'LVP note', windowComments: 'Window note', areaUpgrades: [{ areaId: 'kitchen', clientComment: 'Area note', comments: 'INTERNAL area' }] }) });
    expect(m.notes.map((n) => n.label).slice(0, 2)).toEqual(['Main Floor LVP', 'Window Coverings']);
    expect(m.notes.map((n) => n.value)).toContain('Area note');
    expect(JSON.stringify(m).includes('INTERNAL area')).toBe(false);
  });
  test('ticked upgrade interests', () => {
    expect(model({ selections: sel({ upgradeInterests: { 'smart-home': true, closets: false } }) }).interests).toEqual(['Smart home']);
  });
});

describe('swatches: explicit table, exact matches only', () => {
  test('known standard and premium products resolve; anything else has no thumbnail', () => {
    expect(swatchFor('XL Flooring LVP — Wolf River')).toBe('/swatches/pdf/xl-wolf-river.jpg');
    expect(swatchFor('Ceratec Dante 2.0 — Venatino Auguste')).toBe('/swatches/pdf/dante-venatino-auguste.jpg');
    expect(swatchFor('Standard carpet + underpad — Winterbrooke 898')).toBe('/swatches/pdf/carpet-winterbrooke-898.jpg');
    expect(swatchFor('Dream Weaver San Lucas 8623 — Monterey 6429')).toBe('/swatches/pdf/dw-san-lucas-monterey.jpg');
    for (const miss of ['XL Flooring LVP', 'Richomond — Linen', 'Richmond — Linen', 'Panel track', '', null, 'Wolf River']) expect(swatchFor(miss)).toBeNull();
  });
  test('every table entry points at an existing file', () => {
    for (const path of SWATCH_TABLE.values()) expect(`${path}: ${existsSync(join(ROOT, 'public', path))}`).toBe(`${path}: true`);
  });
  test('the premium entries mirror premiumProducts.ts (product name + colour label)', async () => {
    const { PREMIUM_CARPET_STYLES, PREMIUM_LVP_STYLES, colourLabel } = await import('../src/lib/premiumProducts');
    const styles = [...PREMIUM_CARPET_STYLES, ...PREMIUM_LVP_STYLES].filter((s) => s.id !== 'tier-element-premier');
    for (const style of styles) {
      expect(Object.keys(PREMIUM_SWATCHES[style.productName] ?? {}).sort()).toEqual(style.colours.map(colourLabel).sort());
    }
  });
  test('every standard fixture colour with a catalogue image has a swatch', () => {
    const products = new Set(rows.flatMap((row) => buildLineRows(generateQuoteLines(buildGenerateInputFromRow(row, pricing)), { buyerView: true, gstRate: GST }).standard.map((r) => r.product)));
    for (const p of products) {
      if (/— (Cortland|Opal|Wolf River|Pezzo|Piccolo|Venatino Auguste|Winterbrooke 898|Jet Stream 200|Sawgrass 701)$/.test(p)) expect(`${p}: ${!!swatchFor(p)}`).toBe(`${p}: true`);
    }
  });
});

describe('assets the renderer embeds', () => {
  test('fonts and the logo are in public/', async () => {
    const { PDF_FONT_FILES } = await import('../src/lib/pdf/render');
    for (const p of [...Object.values(PDF_FONT_FILES), '/images/bmd-logo-pdf.png']) expect(`${p}: ${existsSync(join(ROOT, 'public', p))}`).toBe(`${p}: true`);
  });
  test('react-pdf is only loaded lazily (dynamic import) from the generator paths', () => {
    for (const f of ['src/lib/buyerPdfGenerator.ts', 'src/lib/savedSubmissionPdf.ts', 'src/lib/pdf/model.ts', 'src/lib/pdf/render.ts']) {
      const src = readFileSync(join(ROOT, f), 'utf8');
      expect(`${f}: ${/^import[^;]*from '@react-pdf\/renderer'/m.test(src) || /from '\.\/SelectionDocument'/.test(src) || /^import[^;]*jspdf/im.test(src)}`).toBe(`${f}: false`);
    }
    expect(readFileSync(join(ROOT, 'src/lib/pdf/render.ts'), 'utf8')).toContain("import('@react-pdf/renderer')");
  });
});

void rowFixture;

describe('tasks and staff notes reach the buyer PDF (integration wiring)', () => {
  test('buyer-visible staff notes print under "Your notes" with a Winnipeg date and no author', () => {
    const m = model({ teamNotes: [{ body: '  Grout sample left at the sales office  ', date: '2026-12-18T20:00:00Z' }, { body: '   ', date: '2026-12-18T20:00:00Z' }] });
    const team = m.notes.filter((n) => n.label.startsWith('From the BMD team'));
    expect(team).toEqual([{ label: 'From the BMD team · 18 December 2026', value: 'Grout sample left at the sales office' }]);
  });
  test('open client-visible tasks become the "To be confirmed" questions', async () => {
    const { buyerVisibleOpenTaskTitles } = await import('../src/lib/tasks/buyerVisible');
    const qs = buyerVisibleOpenTaskTitles([
      { title: 'Confirm den shelving', status: 'open', client_visible: true, created_at: '2026-12-01' },
      { title: 'Internal: call supplier', status: 'open', client_visible: false, created_at: '2026-12-02' },
      { title: 'Choose grout', status: 'done', client_visible: true, created_at: '2026-12-03' },
    ]);
    expect(model({ openQuestions: qs }).toBeConfirmed.questions).toEqual(['Confirm den shelving']);
  });
  test('saved-submission and snapshot PDFs load the extras; /my-quote (buyer session) does not', () => {
    const src = readFileSync(join(ROOT, 'src/lib/savedSubmissionPdf.ts'), 'utf8');
    expect(src).toContain('loadBuyerPdfExtras(id)');
    expect(src).toContain('loadBuyerPdfExtras(submission.id)');
    const myQuote = src.slice(src.indexOf('export async function generateBuyerQuotePdf'), src.indexOf('export async function generateSnapshotBuyerPdf'));
    expect(myQuote).not.toContain('loadBuyerPdfExtras');
  });
});
