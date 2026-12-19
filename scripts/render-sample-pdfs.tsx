// Visual check (not a test): renders three fixture homes as buyer summary, quote for signature and staff copy through
// the real SelectionDocument, writes the PDFs to OUT_DIR and page 1-2 PNGs (pdftoppm -r 80) beside them.
//   bun scripts/render-sample-pdfs.tsx [outDir]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import liveSubmissions from './fixtures/live-submissions.json';
import pricingSnapshot from './fixtures/pricing-snapshot.json';
import type { PricingSnapshot } from './lib/fixturePricing';
import { buildGenerateInputFromRow, pricingFromRows, type SubmissionRow } from './lib/generateInputFromRow';
import { generateQuoteLines, type QuoteLine } from '../supabase/functions/_shared/quoteLines.ts';
import { toBuyerPdfSelections } from '../src/lib/buyerPdfSelections';
import { internalAreaNotes } from '../src/lib/areaNotes';
import { buildPdfModel, type PdfDocumentKind } from '../src/lib/pdf/model';
import { renderSelectionPdf } from '../src/lib/pdf/render';
import { nodeAssetLoader } from './lib/pdfNodeAssets';

const OUT = process.argv[2] || '/mnt/project-files/glendale-upgrade/pdf/';
mkdirSync(OUT, { recursive: true });
const pricing = pricingFromRows(pricingSnapshot as unknown as PricingSnapshot);
const rows = liveSubmissions as unknown as SubmissionRow[];
const byUnit = (u: string) => structuredClone(rows.find((r) => r.unit_number === u)!) as Record<string, unknown>;
const preparedAt = new Date('2026-12-19T15:00:00Z');

const extra = (over: Partial<QuoteLine>): QuoteLine => ({
  sort_order: 900, section: 'other', location: 'Kitchen', label: 'Line', unit: 'flat', pricing_mode: 'manual',
  status: 'pending', client_visible: true, source: 'office', provisional: false, amount: null, ...over,
});

interface Fixture { name: string; row: Record<string, unknown>; lines: QuoteLine[]; openQuestions?: string[] }
const fixtures: Fixture[] = [];
{ // 1. Simple home: everything standard.
  const row = { ...byUnit('27'), first_name: 'Avery', last_name: 'Lindqvist', email: 'avery@example.com', estimated_possession_date: '2027-05-31' };
  fixtures.push({ name: 'simple', row, lines: generateQuoteLines(buildGenerateInputFromRow(row as never, pricing)) });
}
{ // 2. Heavy upgrades (unit 24) with buyer notes and premium swatches.
  const row = { ...byUnit('24'), first_name: 'Morgan', last_name: 'Okafor', email: 'morgan.okafor@example.com', estimated_possession_date: '2027-06-01',
    lvp_comments: 'Please keep the plank direction running toward the patio doors.', window_comments: 'Motorised shades on both patio doors, white fabric.',
    sales_comments: 'Buyer prefers calls after 5 pm.', admin_notes: 'Confirm Somfy hub location with electrician.' };
  const lines = generateQuoteLines(buildGenerateInputFromRow(row as never, pricing)).map((l) => l.label === 'Non Standard LVP Color' ? { ...l, internal_note: 'Supplier quote #4471 pending' } : l);
  lines.push(extra({ section: 'flooring', location: 'Primary Bedroom', label: 'Premium carpet', status: 'upgrade', amount: 1620, quantity: 18, unit: 'sqyd', unit_price: 90,
    product_name: 'Dream Weaver San Lucas 8623', product_colour: 'Monterey 6429', sort_order: 15 }));
  lines.push(extra({ section: 'flooring', location: 'Main Living', label: 'Premium LVP', status: 'upgrade', amount: 4230, quantity: 940, unit: 'sqft', unit_price: 4.5,
    product_name: 'Richmond Synergy Premium Plank', product_colour: 'Linen RVISYPRLINE', sort_order: 16, client_note: 'Matte finish, no bevel.' }));
  fixtures.push({ name: 'heavy', row, lines });
}
{ // 3. Many pending items and open questions (unit 31).
  const row = { ...byUnit('31'), first_name: 'Sam', last_name: 'Chen-Ruiz', email: 'sam.chenruiz@example.com', estimated_possession_date: '2027-01-15',
    upgrade_comments: 'We would like the tile and backsplash decided at the same meeting.' };
  const lines = generateQuoteLines(buildGenerateInputFromRow(row as never, pricing));
  lines.push(
    extra({ section: 'bathroom', location: 'Primary Ensuite', label: 'Frameless glass shower door', status: 'under_review', amount: 2140 }),
    extra({ section: 'other', location: 'Kitchen', label: 'Under-cabinet lighting', status: 'pending' }),
    extra({ section: 'tile', location: 'Main Bathroom', label: 'Accent wall tile', status: 'pending', product_name: 'Inizio', product_colour: 'Cenere' }),
    extra({ section: 'other', location: 'Den', label: 'Built-in shelving', status: 'deferred', amount: 3200 }),
    extra({ section: 'flooring', location: 'Main Living', label: 'Stair nosing colour match', status: 'pending', provisional: true }),
  );
  fixtures.push({ name: 'pending', row, lines, openQuestions: [
    'Confirm whether the den ceiling height allows the built-in shelving as drawn.',
    'Choose between matte and polished finish for the accent wall tile.',
    'Confirm the kitchen lighting circuit with the electrician before pricing.',
  ] });
}

const copies: Array<{ copy: string; kind: PdfDocumentKind; staff: boolean; footer?: string; version?: number }> = [
  { copy: 'buyer-summary', kind: 'summary', staff: false, footer: 'Submitted selections — submitted' },
  { copy: 'quote-for-signature', kind: 'quote_for_signature', staff: false, version: 3 },
  { copy: 'staff', kind: 'summary', staff: true, footer: 'STAFF COPY — Contains internal notes' },
];

const written: string[] = [];
for (const f of fixtures) {
  for (const c of copies) {
    const s = f.row as never;
    const model = buildPdfModel({
      selections: toBuyerPdfSelections(s), quote: { lines: f.lines, gstRate: pricing.gstRate }, kind: c.kind,
      quoteVersion: c.version ?? null, footerNote: c.footer, preparedAt, openQuestions: f.openQuestions,
      staff: c.staff ? { submittedAt: f.row.created_at as string, status: f.row.status as string, adminNotes: f.row.admin_notes as string,
        salesComments: f.row.sales_comments as string, areaInternalNotes: internalAreaNotes(f.row.area_upgrades as never) } : null,
      sourceNote: c.staff ? 'Generated from selections (not yet itemised)' : undefined,
    });
    const blob = await renderSelectionPdf(model, nodeAssetLoader);
    const file = join(OUT, `${f.name}-${c.copy}.pdf`);
    writeFileSync(file, Buffer.from(await blob.arrayBuffer()));
    const png = spawnSync('pdftoppm', ['-r', '80', '-png', '-f', '1', '-l', '2', file, join(OUT, `${f.name}-${c.copy}`)]);
    if (png.status !== 0) console.warn(`pdftoppm failed for ${file}`);
    written.push(file);
  }
}
console.log(written.join('\n'));
