// Swatch thumbnails for the buyer PDF. An EXPLICIT lookup table, no fuzzy matching: the key is the printed
// "product — colour" text of a line row (LineRow.product, built by buildLineRows from product_name + product_colour),
// compared case-insensitively after trimming. A row whose text is not listed here simply has no thumbnail.
//
// The images are 160 px JPEG crops in public/swatches/pdf/, made from src/assets/* (standard and Synergy swatches) and
// public/swatches/dreamweaver/*-thumb.webp (react-pdf cannot embed WebP). Keys mirror the stored text:
//   standard: mockData option names with the generator's product names (quoteLines.ts);
//   premium:  premiumProducts.ts `productName` + `colourLabel(colour)` ("Dream Weaver San Lucas 8623 — East Cape 6130").
// TIER Element Premier has only room photos (not swatches), so it is deliberately absent.
// scripts/pdf-model.test.ts checks every premium catalogue colour with a swatch is listed and every file exists.

const P = (file: string) => `/swatches/pdf/${file}.jpg`;

const STANDARD_LVP = { Cortland: 'xl-cortland', Opal: 'xl-opal', 'Wolf River': 'xl-wolf-river' } as const;
const DANTE_TILE = { Pezzo: 'dante-pezzo', Piccolo: 'dante-piccolo', 'Venatino Auguste': 'dante-venatino-auguste' } as const;
const STANDARD_CARPET = {
  'Winterbrooke 898': 'carpet-winterbrooke-898', 'Midnight Shadow 427': 'carpet-midnight-shadow-427',
  'Jet Stream 200': 'carpet-jet-stream-200', 'Sawgrass 701': 'carpet-sawgrass-701',
} as const;

/** Premium catalogue (premiumProducts.ts): product name → { colour label → file }. */
export const PREMIUM_SWATCHES: Record<string, Record<string, string>> = {
  'Dream Weaver San Lucas 8623': {
    'East Cape 6130': 'dw-san-lucas-east-cape', 'Carmel Valley 6235': 'dw-san-lucas-carmel-valley',
    'Santiago 6253': 'dw-san-lucas-santiago', 'Monterey 6429': 'dw-san-lucas-monterey',
    'Lockwood 8294': 'dw-san-lucas-lockwood', 'Arch of Cabo 8985': 'dw-san-lucas-arch-of-cabo',
  },
  'Dream Weaver Valter 8655': {
    'Sand Island 8215': 'dw-valter-sand-island', 'Prairie Grove 8120': 'dw-valter-prairie-grove',
    'The Dunes 8080': 'dw-valter-the-dunes', 'Yuca Bloom 2769': 'dw-valter-yuca-bloom', 'Oberon 8027': 'dw-valter-oberon',
    'Point Break 8153': 'dw-valter-point-break', 'Rockaway 8199': 'dw-valter-rockaway', 'Cabo 2703': 'dw-valter-cabo',
    'Beacon 8095': 'dw-valter-beacon', 'Fortress 8172': 'dw-valter-fortress', 'Sweet Spot 8077': 'dw-valter-sweet-spot',
    'Vintage China 8227': 'dw-valter-vintage-china',
  },
  'Richmond Synergy Premium Plank': {
    'Toffee RVISYPRTOFF': 'synergy-toffee', 'Dove RVISYPRDOVE': 'synergy-dove', 'Linen RVISYPRLINE': 'synergy-linen',
    'Wheat Field RVISYPRWHEA': 'synergy-wheat-field', 'Woodcraft RVISYPRWOOD': 'synergy-woodcraft',
    'Driftwood RVISYPRDRIF': 'synergy-driftwood',
  },
};

const entries: Array<[string, string]> = [];
const add = (product: string, colours: Record<string, string>) => {
  for (const [colour, file] of Object.entries(colours)) entries.push([`${product} — ${colour}`, P(file)]);
};
add('XL Flooring LVP', STANDARD_LVP);
add('Ceratec Dante 2.0', DANTE_TILE);
add('Luxor I carpet + standard underpad', STANDARD_CARPET);
add('Standard carpet + underpad', STANDARD_CARPET);
for (const [product, colours] of Object.entries(PREMIUM_SWATCHES)) add(product, colours);

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Printed "product — colour" text → public path of its swatch. */
export const SWATCH_TABLE: ReadonlyMap<string, string> = new Map(entries.map(([k, v]) => [norm(k), v]));

/** The swatch for a printed product text, or null when there is no confident (exact) match. */
export function swatchFor(productText: string | null | undefined): string | null {
  if (!productText) return null;
  return SWATCH_TABLE.get(norm(productText)) ?? null;
}
