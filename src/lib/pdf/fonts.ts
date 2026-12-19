// Font families and asset sources the PDF document is rendered with (kept apart from SelectionDocument.tsx so that
// file exports components only).
export interface PdfFonts { body: string; display: string; embedded: boolean }
export const EMBEDDED_FONTS: PdfFonts = { body: 'Inter', display: 'Cormorant Garamond', embedded: true };
export const FALLBACK_FONTS: PdfFonts = { body: 'Helvetica', display: 'Helvetica', embedded: false };

/** Resolved asset sources (null = not available; the element is left out). */
export interface PdfAssets { logo: string | null; swatch: (path: string | null) => string | null }
