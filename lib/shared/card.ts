/**
 * Event cards (entry passes): a template says which details are printed on a
 * background image and where. Isomorphic: used by the API, the template
 * editor and the page a payer downloads the card from.
 */

export const CARD_FIELD_KEYS = ["name", "memberId", "items", "quantity", "ref", "title", "eventDate", "venue", "amount", "phone", "qr"] as const;
export type CardFieldKey = (typeof CARD_FIELD_KEYS)[number];

export const CARD_FIELD_LABELS: Record<CardFieldKey, string> = {
  name: "Name",
  memberId: "PNS ID",
  items: "What was paid for",
  quantity: "Number of people",
  ref: "Card number",
  title: "Event name",
  eventDate: "Event date",
  venue: "Venue",
  amount: "Amount paid",
  phone: "Phone",
  qr: "QR code",
};

export type CardAlign = "left" | "center" | "right";

/**
 * One printed detail. `x`/`y` are in % of the card (0–100): `x` is the left
 * edge, centre or right edge of the text (by `align`), `y` its vertical
 * centre. `size` is the text height (or the QR code's side) in % of the
 * card's height, so a template looks the same at any resolution.
 */
export type CardField = { key: CardFieldKey; x: number; y: number; size: number; color: string; bold: boolean; align: CardAlign };

export type CardTemplateShape = { background: string | null; width: number; height: number; fields: CardField[] };

/** The text printed for each key (the QR code is drawn from `qrText`). */
export type CardData = Record<Exclude<CardFieldKey, "qr">, string>;

export const CARD_DEFAULT_SIZE = { width: 1200, height: 750 } as const;
export const CARD_LIMITS = { minSide: 300, maxSide: 4000 } as const;

/** What a new field looks like when it is switched on. */
export function defaultCardField(key: CardFieldKey, dark = false): CardField {
  const color = dark ? "#FFFFFF" : "#12241D";
  switch (key) {
    case "title":
      return { key, x: 6, y: 12, size: 7, color: "#FFFFFF", bold: true, align: "left" };
    case "name":
      return { key, x: 6, y: 40, size: 8, color, bold: true, align: "left" };
    case "memberId":
      return { key, x: 6, y: 51, size: 4.2, color, bold: false, align: "left" };
    case "items":
      return { key, x: 6, y: 64, size: 4.6, color, bold: true, align: "left" };
    case "quantity":
      return { key, x: 6, y: 72, size: 4, color, bold: false, align: "left" };
    case "eventDate":
      return { key, x: 6, y: 84, size: 4, color, bold: false, align: "left" };
    case "venue":
      return { key, x: 6, y: 91, size: 4, color, bold: false, align: "left" };
    case "ref":
      return { key, x: 82, y: 91, size: 3.6, color, bold: true, align: "center" };
    case "amount":
      return { key, x: 94, y: 12, size: 4.5, color: "#FFFFFF", bold: true, align: "right" };
    case "phone":
      return { key, x: 6, y: 57, size: 4, color, bold: false, align: "left" };
    case "qr":
      return { key, x: 82, y: 60, size: 40, color: "#12241D", bold: false, align: "center" };
  }
}

/** A sensible starting layout for a new template. */
export const DEFAULT_CARD_FIELDS: CardField[] = (["title", "name", "memberId", "items", "eventDate", "venue", "ref", "qr"] as const).map(k => defaultCardField(k));

/** Shown in the template editor's preview. */
export const SAMPLE_CARD_DATA: CardData = {
  name: "Md. Abdur Rahman",
  memberId: "PNS-00125",
  items: "Adult × 2, Child × 1",
  quantity: "3 people",
  ref: "PAY-2027-00042",
  title: "Annual Picnic 2027",
  eventDate: "Friday, 12 February 2027",
  venue: "Purbachal Club Ground",
  amount: "BDT 3,800",
  phone: "01711 000000",
};

/** Keep only well-formed fields (one per key), clamped to the card. */
export function sanitizeCardFields(input: unknown): CardField[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: CardField[] = [];
  const clamp = (v: unknown, min: number, max: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  for (const raw of input) {
    const f = raw as Partial<CardField> | null;
    if (!f || !CARD_FIELD_KEYS.includes(f.key as CardFieldKey) || seen.has(f.key as string)) continue;
    seen.add(f.key as string);
    const base = defaultCardField(f.key as CardFieldKey);
    out.push({
      key: f.key as CardFieldKey,
      x: clamp(f.x, 0, 100, base.x),
      y: clamp(f.y, 0, 100, base.y),
      size: clamp(f.size, 1, 90, base.size),
      color: typeof f.color === "string" && /^#[0-9a-f]{6}$/i.test(f.color) ? f.color : base.color,
      bold: f.bold === true,
      align: f.align === "center" || f.align === "right" ? f.align : "left",
    });
  }
  return out;
}
