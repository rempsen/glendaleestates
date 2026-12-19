// Renders a PdfModel to a PDF Blob through SelectionDocument. react-pdf and the document component are loaded with a
// dynamic import() so they live in their own chunk and the main bundle does not grow.
//
// Resilience: fonts and images are checked before rendering. A missing font falls back to Helvetica; a missing image
// is left out. If rendering with the embedded fonts still throws, it retries once with Helvetica and no images, so a
// font or image problem never stops a buyer from getting the document.
import type { PdfModel } from './model';
import { EMBEDDED_FONTS, FALLBACK_FONTS } from './fonts';

export const PDF_FONT_FILES = {
  inter400: '/fonts/inter-latin-400-normal.woff',
  inter500: '/fonts/inter-latin-500-normal.woff',
  inter600: '/fonts/inter-latin-600-normal.woff',
  cormorant600: '/fonts/cormorant-garamond-latin-600-normal.woff',
} as const;

/** Where assets come from: the browser fetches them from the site; scripts and tests read public/ from disk. */
export interface PdfAssetLoader {
  /** Public path ("/fonts/x.woff") → a src react-pdf can load (URL or file path). */
  resolve(path: string): string;
  exists(path: string): Promise<boolean>;
}

export const browserAssetLoader: PdfAssetLoader = {
  resolve: (path) => new URL(path, window.location.origin).href,
  exists: async (path) => {
    try {
      const r = await fetch(new URL(path, window.location.origin).href, { cache: 'force-cache' });
      return r.ok && !(r.headers.get('content-type') || '').includes('text/html');
    } catch {
      return false;
    }
  },
};

const defaultLoader = (): PdfAssetLoader => {
  if (typeof window !== 'undefined' && window.location) return browserAssetLoader;
  throw new Error('renderSelectionPdf: pass an asset loader outside the browser');
};

let fontsRegistered = false;

export async function renderSelectionPdf(model: PdfModel, loader: PdfAssetLoader = defaultLoader()): Promise<Blob> {
  const [rp, { SelectionDocument }, React] = await Promise.all([
    import('@react-pdf/renderer'), import('./SelectionDocument'), import('react'),
  ]);

  const check = async (paths: string[]) => {
    const ok = await Promise.all(paths.map((p) => loader.exists(p)));
    return new Set(paths.filter((_, i) => ok[i]));
  };
  const swatchPaths = [...new Set([...model.rooms.flatMap((r) => r.rows), ...model.toBeConfirmed.rows]
    .map((r) => r.swatch).filter((s): s is string => !!s))];
  const [fontOk, imageOk] = await Promise.all([check(Object.values(PDF_FONT_FILES)), check([model.header.logo, ...swatchPaths])]);

  const useEmbedded = fontOk.size === Object.keys(PDF_FONT_FILES).length;
  if (useEmbedded && !fontsRegistered) {
    rp.Font.register({
      family: 'Inter',
      fonts: [
        { src: loader.resolve(PDF_FONT_FILES.inter400), fontWeight: 400 },
        { src: loader.resolve(PDF_FONT_FILES.inter500), fontWeight: 500 },
        { src: loader.resolve(PDF_FONT_FILES.inter600), fontWeight: 600 },
      ],
    });
    rp.Font.register({ family: 'Cormorant Garamond', fonts: [{ src: loader.resolve(PDF_FONT_FILES.cormorant600), fontWeight: 600 }] });
    fontsRegistered = true;
  }
  // Names, colours and product codes must never break mid-word.
  rp.Font.registerHyphenationCallback((word) => [word]);

  const assets = (withImages: boolean) => ({
    logo: withImages && imageOk.has(model.header.logo) ? loader.resolve(model.header.logo) : null,
    swatch: (p: string | null) => (withImages && p && imageOk.has(p) ? loader.resolve(p) : null),
  });
  const render = (embedded: boolean, withImages: boolean) => rp.pdf(React.createElement(SelectionDocument, {
    model, fonts: embedded ? EMBEDDED_FONTS : FALLBACK_FONTS, assets: assets(withImages),
  }) as never).toBlob();

  try {
    return await render(useEmbedded, true);
  } catch (e) {
    console.warn('PDF render failed; retrying with Helvetica and no images:', e);
    return await render(false, false);
  }
}

/** Base64 of a Blob, without the data-URL prefix (the contract of the old jsPDF returnBase64 path). */
export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Browser download of a Blob under a file name. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
