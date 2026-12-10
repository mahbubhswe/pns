/**
 * Payment pages: public pages an admin builds to collect money for an event,
 * a picnic, yearly dues, a donation… Isomorphic (used by the API and the UI).
 */

/** Something that can be paid for, e.g. { label: "Adult", amount: 1500 }. */
export type PayOption = { id: string; label: string; amount: number };

export const PAY_FIELD_TYPES = ["text", "phone", "number", "select"] as const;
export type PayFieldType = (typeof PAY_FIELD_TYPES)[number];
export const PAY_FIELD_TYPE_LABELS: Record<PayFieldType, string> = {
  text: "Text",
  phone: "Phone number",
  number: "Number",
  select: "Choose one (dropdown)",
};

/** An extra question on the form. `choices` is used by "select" only. */
export type PayField = { id: string; label: string; type: PayFieldType; required: boolean; choices: string[] };

/** Why a page can't take payments right now (null = it can). */
export type PayPageClosedReason = "closed" | "deadline" | "full" | "gateway" | null;

export const PAY_PAGE_LIMITS = { options: 10, fields: 12, maxQty: 50 } as const;

/** A URL-safe name from a title: "Milonmela 2027!" → "milonmela-2027". */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** PAY-<year>-<id>, shown to the payer. */
export function formatPaymentRef(id: number, createdAt: Date = new Date()): string {
  return `PAY-${createdAt.getFullYear()}-${String(id).padStart(5, "0")}`;
}
