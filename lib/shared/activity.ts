// The activity log's categories and how long each is kept. Isomorphic: the
// server uses it to file and clean up entries, the dashboard to label them.

export const ACTIVITY_CATEGORY_KEYS = ["auth", "content", "members", "settings", "access", "payments", "accounting"] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORY_KEYS)[number];

// How long each kind of entry is kept, following common audit-log practice:
// - logins: 1 year (PCI DSS 10.7 / ISO 27001 keep security logs at least 12 months);
// - content edits: 2 years (low risk, but long enough to answer "who changed this?");
// - members, settings, staff & roles: 5 years (records about people and access rights);
// - payments and accounting: forever (money; vouchers are never deleted either).
// keepDays: null = kept forever.
export const ACTIVITY_CATEGORIES: ReadonlyArray<{ key: ActivityCategory; label: string; keepDays: number | null }> = [
  { key: "auth", label: "Logins", keepDays: 365 },
  { key: "content", label: "Content", keepDays: 365 * 2 },
  { key: "members", label: "Members", keepDays: 365 * 5 },
  { key: "settings", label: "Settings", keepDays: 365 * 5 },
  { key: "access", label: "Staff & roles", keepDays: 365 * 5 },
  { key: "payments", label: "Events & payments", keepDays: null },
  { key: "accounting", label: "Accounting", keepDays: null },
];

export const activityCategoryLabel = (key: string) => ACTIVITY_CATEGORIES.find(c => c.key === key)?.label ?? key;

/** "30 days", "1 year", "forever". */
export function keepText(days: number | null): string {
  if (days === null) return "forever";
  if (days < 365) return `${days} days`;
  const years = Math.round(days / 365);
  return `${years} ${years === 1 ? "year" : "years"}`;
}
