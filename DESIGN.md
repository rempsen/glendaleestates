# Design system (Glendale Selections Hub)

Mode: **Operate** for the admin console and tasks; **Read** for buyer PDFs and `/my-quote`. Refinement of the incumbent look, not a redesign: keep the brand.

## Brand (keep)
- Primary: forest green `hsl(152 32% 28%)` (`--primary`, PDF rgb 45,70,60). One accent at a time; terracotta `--accent` only for rare emphasis.
- Surfaces: warm off-white `--background`, cards `--card`, hairline borders `--border`.
- Type: **Inter** for all UI and numbers; **Cormorant Garamond** only for page titles / PDF display headings. Logo: `public/images/bmd-logo.png`, always at its natural aspect ratio.

## Rules for new and refined admin surfaces
- Type scale (UI): 12 / 13 / 14 (body) / 16 / 20 / 24. Weights 400, 500, 600 only.
- Spacing: 4px grid; 8 / 12 / 16 / 24 / 32 between groups. Dense tables use 36px rows.
- Numbers: `tabular-nums`, right-aligned, always `$1,234.00` via the existing formatters; GST shown separately.
- Status words, not colours alone: Included, Upgrade, To be confirmed (pending / under review), Deferred, Custom price. Colour chips are secondary.
- Inline editing with autosave and an Undo toast instead of confirm dialogs; confirm only for irreversible actions (send for signature, delete a quote).
- Side panels (`Sheet`) for detail editing (line inspector, task detail); never stack modals.
- Keyboard: Cmd/Ctrl-K command palette; Esc closes panels; Enter saves single-line fields.
- Empty states say what to do next in one line. Loading uses skeletons, not spinners, for lists.
- No gradients, glows or decorative shadows on new admin surfaces; `--shadow-sm` at most. Radius `--radius`.
- Accessible: visible focus ring (`--ring`), 4.5:1 text contrast, every icon button has an aria-label.

## Buyer PDF rules
- Letter size, 0.6in margins. Header and footer on every page with "Page x of y".
- Inter (embedded) for text and figures; Cormorant Garamond for the document title only.
- Three sizes in body: 9 / 10.5 / 14pt; title 22pt. Single accent colour (primary green).
- Room-by-room rows with swatch thumbnails; buyers never see a status column, internal notes or reasons for custom prices.
