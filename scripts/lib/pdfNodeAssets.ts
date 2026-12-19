// Asset loader for rendering SelectionDocument outside the browser (bun scripts and tests): public/ on disk.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { PdfAssetLoader } from '../../src/lib/pdf/render';

const PUBLIC = join(import.meta.dir, '..', '..', 'public');
export const nodeAssetLoader: PdfAssetLoader = {
  resolve: (path) => join(PUBLIC, path),
  exists: async (path) => existsSync(join(PUBLIC, path)),
};
/** Every asset reported missing: exercises the Helvetica / no-image fallback. */
export const missingAssetLoader: PdfAssetLoader = { resolve: (path) => join(PUBLIC, path), exists: async () => false };
