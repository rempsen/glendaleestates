import type { QuoteLine } from '@/lib/quoteLines';
import { buildPdfModel, type PdfDocumentKind, type PdfStaffRecord } from '@/lib/pdf/model';
import type { PdfAssetLoader } from '@/lib/pdf/render';

// Phase 2 Task 10 (spec §6.11): the PDF renders quote lines. Rows come from buildLineRows and every total from
// sumQuoteLines (via the same module), so this file holds no pricing arithmetic.
// PDF upgrade (2026-12): the document is laid out by src/lib/pdf/SelectionDocument.tsx (react-pdf, loaded lazily) from
// the pure model in src/lib/pdf/model.ts (buildPdfModel → buildLineRows(...) + clientNoteEntries). The exported names,
// signatures and return contracts are unchanged, so callers did not change.

export { buildHomeDetailRows, buyerOpenQuestions, type BuyerSelections } from '@/lib/pdf/selections';
import type { BuyerSelections } from '@/lib/pdf/selections';

// Options for PDF output
interface PdfOutputOptions {
  returnBase64?: boolean;
  saveToFile?: boolean;
  /** Staff-only copy: all lines, the Office Record and the internal-notes block. Never set for buyer-facing PDFs. */
  staffRecord?: PdfStaffRecord;
  footerLabel?: string;
  /** Staff copy only: small note (e.g. lines generated from selections because none are stored yet). */
  sourceNote?: string;
  /** Which document this is (title and footer). Default: summary when a footer label or staff record is given, else preview. */
  kind?: PdfDocumentKind;
  quoteVersion?: number | null;
  /** Open questions for "To be confirmed"; default: the selection's client-visible follow-ups. */
  openQuestions?: string[];
  /** Buyer-visible staff notes, printed under "Your notes" (see buildPdfModel). */
  teamNotes?: { body: string; date: string }[];
  /** Outside the browser (scripts/tests): where fonts and images are read from. */
  assetLoader?: PdfAssetLoader;
}

/** The lines to print and the GST rate for sumQuoteLines. */
export interface PdfQuote { lines: QuoteLine[]; gstRate: number }

export async function generateBuyerPreviewPDF(
  selections: BuyerSelections,
  quote: PdfQuote,
  outputOptions?: PdfOutputOptions
): Promise<string | void> {
  const { returnBase64 = false, saveToFile = true, staffRecord, footerLabel, sourceNote, assetLoader } = outputOptions || {};
  const kind: PdfDocumentKind = outputOptions?.kind ?? (staffRecord || footerLabel ? 'summary' : 'preview');
  const model = buildPdfModel({
    selections, quote, kind,
    staff: staffRecord ?? null,
    footerNote: footerLabel,
    // The generated-lines note is staff-only, as before.
    sourceNote: staffRecord ? sourceNote : undefined,
    quoteVersion: outputOptions?.quoteVersion ?? null,
    openQuestions: outputOptions?.openQuestions,
    teamNotes: outputOptions?.teamNotes,
  });

  const { renderSelectionPdf, saveBlob, blobToBase64 } = await import('@/lib/pdf/render');
  const blob = await renderSelectionPdf(model, assetLoader);

  if (saveToFile) saveBlob(blob, model.fileName);
  // Base64 string without the data-URL prefix.
  if (returnBase64) return blobToBase64(blob);
}
