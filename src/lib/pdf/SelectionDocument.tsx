// The designed buyer / staff selections PDF (react-pdf). Lays out a PdfModel and nothing else: every word, amount and
// date comes from buildPdfModel (model.ts). Loaded only through render.ts with a dynamic import, so react-pdf stays out
// of the main bundle. DESIGN.md "Buyer PDF rules": Letter, 0.6in margins, fixed header + footer with "Page x of y",
// Inter for text and figures (9 / 10.5 / 14pt), Cormorant Garamond for the title only (22pt), one accent colour.
import React from 'react';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { PdfField, PdfModel, PdfRoom, PdfRow } from './model';
import { STAFF_BAND_TEXT } from './model';

import type { PdfAssets, PdfFonts } from './fonts';

const PT = 72;
const MARGIN = 0.6 * PT; // 43.2pt
const HEADER_H = 30;
const FOOTER_H = 24;

const C = {
  green: '#2D463C', // rgb(45,70,60), the brand primary
  ink: '#232825',
  muted: '#5F6661', // 5.9:1 on white
  rule: '#DCD7CE',
  hair: '#E9E5DD',
  surface: '#F6F4F0',
  band: '#2D463C',
  bandTint: '#EEF2EF',
};
const S = { small: 9, body: 10.5, heading: 14, title: 22 };
// Line height is set per text style, never on the page (see `page`).
const LH = 1.35;

const makeStyles = (f: PdfFonts) => StyleSheet.create({
  page: {
    // No lineHeight here: react-pdf drops a `render` text (the page number) that inherits one. Each text style sets its own.
    fontFamily: f.body, fontSize: S.body, color: C.ink,
    paddingTop: MARGIN + HEADER_H + 14, paddingBottom: MARGIN + FOOTER_H + 6, paddingHorizontal: MARGIN,
  },
  header: {
    position: 'absolute', top: MARGIN, left: MARGIN, right: MARGIN, height: HEADER_H,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end',
    borderBottomWidth: 0.75, borderBottomColor: C.rule, paddingBottom: 7,
  },
  logo: { height: 24 },
  brandText: { fontSize: S.small, fontWeight: 600, color: C.green, letterSpacing: 0.6 },
  headerRight: { fontSize: S.small, color: C.muted },
  footer: {
    position: 'absolute', bottom: MARGIN, left: MARGIN, right: MARGIN, height: FOOTER_H,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end',
    borderTopWidth: 0.75, borderTopColor: C.rule, paddingTop: 6, fontSize: S.small, color: C.muted,
  },
  footerLeft: { maxWidth: '78%' },
  // A dynamic (render) text needs an explicit width: react-pdf lays it out before the page count is known.
  pageNo: {
    position: 'absolute', bottom: MARGIN, right: MARGIN, width: 120, textAlign: 'right',
    fontSize: S.small, color: C.muted,
  },
  num: { fontFeatureSettings: ['tnum'] } as never,

  // Page 1
  titleBlock: { marginBottom: 18 },
  title: { fontFamily: f.display, fontWeight: 600, fontSize: S.title, color: C.green, lineHeight: 1.1 },
  subtitle: { lineHeight: LH, fontSize: S.body, color: C.muted, marginTop: 4 },
  intro: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  facts: { width: '52%' },
  fact: { flexDirection: 'row', paddingVertical: 4, borderBottomWidth: 0.5, borderBottomColor: C.hair },
  factLabel: { lineHeight: LH, width: 112, fontSize: S.small, color: C.muted, paddingTop: 1.5 },
  factValue: { lineHeight: LH, flex: 1, fontSize: S.body },

  card: { width: '41%', backgroundColor: C.surface, borderWidth: 0.75, borderColor: C.rule, borderRadius: 3, padding: 14 },
  cardTitle: { fontSize: S.small, fontWeight: 600, color: C.green, marginBottom: 8, letterSpacing: 0.3 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2.5 },
  subtotalRow: { borderTopWidth: 0.5, borderTopColor: C.rule, marginTop: 4, paddingTop: 6 },
  grandRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end',
    borderTopWidth: 1, borderTopColor: C.green, marginTop: 8, paddingTop: 8,
  },
  grandLabel: { fontSize: S.body, fontWeight: 600, color: C.green },
  grandAmount: { fontSize: S.heading + 2, fontWeight: 600, color: C.green },
  cardNote: { lineHeight: LH, fontSize: S.small, color: C.muted, marginTop: 8 },

  // Sections
  section: { marginTop: 26 },
  h2: { fontSize: S.heading, fontWeight: 600, color: C.green, marginBottom: 2 },
  lede: { lineHeight: LH, fontSize: S.small, color: C.muted, marginBottom: 6 },
  room: { marginTop: 12 },
  roomName: {
    fontSize: S.small, fontWeight: 600, color: C.green, letterSpacing: 0.4,
    paddingBottom: 4, borderBottomWidth: 0.75, borderBottomColor: C.rule,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: C.hair },
  swatchCol: { width: 34 },
  swatch: { width: 24, height: 24, borderRadius: 2 },
  textCol: { flex: 1, paddingRight: 12 },
  item: { lineHeight: LH, fontSize: S.body, fontWeight: 500 },
  product: { lineHeight: LH, fontSize: S.small, color: C.muted, marginTop: 1 },
  note: { lineHeight: LH, fontSize: S.small, color: C.ink, marginTop: 2 },
  amountCol: { width: 92, alignItems: 'flex-end' },
  amount: { lineHeight: LH, fontSize: S.body, fontWeight: 500 },
  included: { lineHeight: LH, fontSize: S.body, color: C.muted },
  caption: { lineHeight: LH, fontSize: S.small, color: C.muted, marginTop: 1 },

  question: { flexDirection: 'row', paddingVertical: 5, borderBottomWidth: 0.5, borderBottomColor: C.hair },
  plain: { fontSize: S.body, lineHeight: LH },
  bullet: { width: 12, fontSize: S.body, color: C.green },
  noteRow: { paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: C.hair },
  noteLabel: { lineHeight: LH, fontSize: S.small, color: C.muted, marginBottom: 1 },

  ack: { marginTop: 8, borderWidth: 0.75, borderColor: C.rule, borderRadius: 3, padding: 14 },
  ackText: { lineHeight: LH, fontSize: S.body, marginBottom: 5 },
  signer: { flexDirection: 'row', marginTop: 8, paddingTop: 8, borderTopWidth: 0.5, borderTopColor: C.hair },

  // Staff pages
  band: {
    position: 'absolute', top: MARGIN + HEADER_H + 6, left: MARGIN, right: MARGIN,
    backgroundColor: C.band, paddingVertical: 4, paddingHorizontal: 8,
  },
  bandText: { color: '#FFFFFF', fontSize: S.small, fontWeight: 600, letterSpacing: 0.8 },
  staffPage: { paddingTop: MARGIN + HEADER_H + 40 },
  staffTable: { marginTop: 6 },
  staffRow: {
    flexDirection: 'row', paddingVertical: 5, paddingHorizontal: 10, backgroundColor: C.bandTint,
    borderBottomWidth: 0.5, borderBottomColor: '#D5DED9',
  },
  staffLabel: { lineHeight: LH, width: 150, fontSize: S.small, fontWeight: 600, color: C.green, paddingTop: 1.5, paddingRight: 8 },
  staffValue: { lineHeight: LH, flex: 1, fontSize: S.body },
  sourceNote: { lineHeight: LH, fontSize: S.small, color: C.muted, marginTop: 10 },
});
type Styles = ReturnType<typeof makeStyles>;

function Header({ m, st, assets }: { m: PdfModel; st: Styles; assets: PdfAssets }) {
  return (
    <View style={st.header} fixed>
      {assets.logo ? <Image src={assets.logo} style={st.logo} /> : <Text style={st.brandText}>{m.header.brand.toUpperCase()}</Text>}
      <Text style={st.headerRight}>{m.header.context}  ·  {m.title}</Text>
    </View>
  );
}

function Footer({ m, st }: { m: PdfModel; st: Styles }) {
  return (
    <>
      <View style={st.footer} fixed>
        <Text style={st.footerLeft}>{m.footer.left}  ·  {m.footer.right}</Text>
      </View>
      {/* A direct, absolutely placed child of the page: react-pdf only re-renders `render` texts reliably there. */}
      <Text style={st.pageNo} fixed render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </>
  );
}

function Facts({ fields, st }: { fields: PdfField[]; st: Styles }) {
  return (
    <View style={st.facts}>
      {fields.map((f) => (
        <View key={f.label} style={st.fact}>
          <Text style={st.factLabel}>{f.label}</Text>
          <Text style={st.factValue}>{f.value}</Text>
        </View>
      ))}
    </View>
  );
}

function TotalsCard({ m, st }: { m: PdfModel; st: Styles }) {
  const total = m.totals.rows.find((r) => r.emphasis === 'total');
  return (
    <View style={st.card} wrap={false}>
      <Text style={st.cardTitle}>Upgrade total</Text>
      {m.totals.rows.filter((r) => r.emphasis !== 'total').map((r) => (
        <View key={r.label} style={r.emphasis === 'subtotal' ? [st.totalRow, st.subtotalRow] : st.totalRow}>
          <Text style={{ color: r.emphasis === 'subtotal' ? C.ink : C.muted }}>{r.label}</Text>
          <Text style={st.num}>{r.amountText}</Text>
        </View>
      ))}
      {total && (
        <View style={st.grandRow}>
          <Text style={st.grandLabel}>{total.label}</Text>
          <Text style={[st.grandAmount, st.num]}>{total.amountText}</Text>
        </View>
      )}
      {!m.totals.hasCharges && <Text style={st.cardNote}>Every selection is included in your home’s purchase price.</Text>}
      {m.totals.note && <Text style={st.cardNote}>{m.totals.note}</Text>}
    </View>
  );
}

function Row({ r, st, assets, swatchCol, showLocation }: { r: PdfRow; st: Styles; assets: PdfAssets; swatchCol: boolean; showLocation?: boolean }) {
  const src = assets.swatch(r.swatch);
  return (
    <View style={st.row} wrap={false}>
      {swatchCol && <View style={st.swatchCol}>{src ? <Image src={src} style={st.swatch} /> : null}</View>}
      <View style={st.textCol}>
        {showLocation && r.location ? <Text style={st.caption}>{r.location}</Text> : null}
        <Text style={st.item}>{r.item}</Text>
        {r.product ? <Text style={st.product}>{r.product}</Text> : null}
        {r.detail ? <Text style={[st.product, st.num]}>{r.detail}</Text> : null}
        {r.note ? <Text style={st.note}>Note: {r.note}</Text> : null}
      </View>
      <View style={st.amountCol}>
        <Text style={r.included || !r.amount.startsWith('$') ? st.included : [st.amount, st.num]}>{r.amount}</Text>
        {r.caption ? <Text style={st.caption}>{r.caption}</Text> : null}
      </View>
    </View>
  );
}

function Room({ room, st, assets, swatchCol }: { room: PdfRoom; st: Styles; assets: PdfAssets; swatchCol: boolean }) {
  const [first, ...rest] = room.rows;
  return (
    <View style={st.room}>
      {/* The room name never sits alone at the foot of a page: it travels with the room's first row. */}
      <View wrap={false}>
        <Text style={st.roomName}>{room.name.toUpperCase()}</Text>
        {first && <Row r={first} st={st} assets={assets} swatchCol={swatchCol} />}
      </View>
      {rest.map((r) => <Row key={r.key} r={r} st={st} assets={assets} swatchCol={swatchCol} />)}
    </View>
  );
}

function staffRows(fields: PdfField[], st: Styles) {
  return fields.map((f, i) => (
    <View key={`${f.label}-${i}`} style={st.staffRow} wrap={false}>
      <Text style={st.staffLabel}>{f.label}</Text>
      <Text style={st.staffValue}>{f.value}</Text>
    </View>
  ));
}

/** A section whose heading (and lede) never sits alone at the foot of a page: it travels with the first item. */
function Section({ title, lede, items, st, keepTogether }: {
  title: string; lede?: string; items: React.ReactNode[]; st: Styles; keepTogether?: boolean;
}) {
  const [first, ...rest] = items;
  return (
    <View style={st.section} wrap={!keepTogether}>
      <View wrap={false}>
        <Text style={st.h2}>{title}</Text>
        {lede ? <Text style={st.lede}>{lede}</Text> : null}
        {first}
      </View>
      {rest}
    </View>
  );
}

function Bullet({ text, aside, st }: { text: string; aside?: string; st: Styles }) {
  return (
    <View style={st.question} wrap={false}>
      <Text style={st.bullet}>•</Text>
      <View style={st.textCol}><Text style={st.plain}>{text}</Text></View>
      {aside ? <View style={st.amountCol}><Text style={st.caption}>{aside}</Text></View> : null}
    </View>
  );
}

function FieldRows({ fields, st }: { fields: PdfField[]; st: Styles }) {
  return fields.map((n, i) => (
    <View key={`${n.label}-${i}`} style={st.noteRow} wrap={false}>
      <Text style={st.noteLabel}>{n.label}</Text>
      <Text style={st.plain}>{n.value}</Text>
    </View>
  ));
}

export function SelectionDocument({ model: m, fonts, assets }: { model: PdfModel; fonts: PdfFonts; assets: PdfAssets }) {
  const st = makeStyles(fonts);
  const swatchCol = m.rooms.some((room) => room.rows.some((r) => assets.swatch(r.swatch)));
  const tbcSwatch = m.toBeConfirmed.rows.some((r) => assets.swatch(r.swatch));
  const tbcItems = [
    ...m.toBeConfirmed.rows.map((r) => <Row key={r.key} r={r} st={st} assets={assets} swatchCol={tbcSwatch} showLocation />),
    ...m.toBeConfirmed.questions.map((q, i) => <Bullet key={`q-${i}`} text={q} aside="Open question" st={st} />),
  ];
  const roomItems = m.rooms.length
    ? m.rooms.map((room) => <Room key={room.name} room={room} st={st} assets={assets} swatchCol={swatchCol} />)
    : [<Text key="none" style={st.lede}>No selections are recorded yet.</Text>];

  return (
    <Document title={`${m.title} — ${m.header.context}`} author="BMD Materials" subject={m.title} creator="Glendale Estates Selections Hub" producer="Glendale Estates Selections Hub">
      <Page size="LETTER" style={st.page}>
        <Header m={m} st={st} assets={assets} />
        <Footer m={m} st={st} />

        <View style={st.titleBlock}>
          <Text style={st.title}>{m.title}</Text>
        </View>

        <View style={st.intro}>
          <Facts fields={m.summary} st={st} />
          <TotalsCard m={m} st={st} />
        </View>

        <Section title="Your selections, room by room" st={st}
          lede="Standard finishes are included in your home’s price; upgrades show their price." items={roomItems} />

        {tbcItems.length > 0 && (
          <Section title="To be confirmed" lede="Not yet priced or approved, and not part of the total above." items={tbcItems} st={st} />
        )}

        {m.interests.length > 0 && (
          <Section title="Upgrade interests" lede="Our team will contact you with details and pricing for these options." st={st}
            items={m.interests.map((t) => <Bullet key={t} text={t} st={st} />)} />
        )}

        {m.notes.length > 0 && <Section title="Your notes" items={FieldRows({ fields: m.notes, st })} st={st} />}

        {m.signature && (
          <Section title={m.signature.heading} st={st} keepTogether items={[
            <View key="ack" style={st.ack}>
              {m.signature.statements.map((t, i) => <Text key={i} style={st.ackText}>{t}</Text>)}
              {m.signature.signers.map((name) => (
                <View key={name} style={st.signer}>
                  <Text style={st.factLabel}>Buyer</Text>
                  <Text style={st.factValue}>{name}</Text>
                </View>
              ))}
            </View>,
          ]} />
        )}
      </Page>

      {m.internal && (
        <Page size="LETTER" style={[st.page, st.staffPage]}>
          <Header m={m} st={st} assets={assets} />
          <View style={st.band} fixed><Text style={st.bandText}>{STAFF_BAND_TEXT.toUpperCase()}</Text></View>
          <Footer m={m} st={st} />

          <Text style={st.h2}>Office Record (Internal — Staff Only)</Text>
          <View style={st.staffTable}>{staffRows(m.internal.officeRecord, st)}</View>

          {m.internal.lineNotes.length > 0 && (
            <Section title={m.internal.lineNotesHeading} st={st} items={staffRows(m.internal.lineNotes, st)} />
          )}
          {m.internal.sourceNote ? <Text style={st.sourceNote}>{m.internal.sourceNote}</Text> : null}
        </Page>
      )}
    </Document>
  );
}
