# Product: Glendale Estates Selections Hub (BMD Materials)

## Who uses it
- **Buyers** of Glendale Estates condos (Winnipeg). They pick flooring, tile, backsplash and window coverings for their unit, review their quote at `/my-quote`, and receive PDFs (summary, quote for signature, signed copy). Often not technical; reading on a phone or a printed page.
- **Inside sales / office staff** (Noni, Brian, Dan): run live buyer meetings in the quote console (`/admin/quotes/:id`), rework quotes months later, set custom prices, write notes, answer pricing requests, send quotes for e-signature. They use it all day on a laptop; speed and trust in the numbers matter most.

## What it must do well
- Every number on screen and on paper comes from `quote_lines` (see AGENTS.md P2 rule). Never invent a second pricing path.
- A buyer must never see internal notes, internal tasks or staff-only prices/reasons.
- Staff must be able to change a price, add buyer-visible text to a selection, add or remove a note, and assign a follow-up task with a due date in seconds, without leaving the home they are working on.

## Tone
Calm, precise, premium but not flashy. Think a well-run architect's office: quiet surfaces, exact numbers, plain words ("Included", "To be confirmed", "Custom price").
