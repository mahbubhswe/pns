// The activity log's categories and how long each is kept. Isomorphic: the
// server uses it to file and clean up entries, the dashboard to label them.

export const ACTIVITY_CATEGORIES = [
  { key: "auth", label: "Logins", keepDays: 90 },
  { key: "content", label: "Content", keepDays: 365 },
  { key: "payments", label: "Events & payments", keepDays: 365 * 2 },
  { key: "members", label: "Members", keepDays: 365 * 3 },
  { key: "settings", label: "Settings", keepDays: 365 * 3 },
  { key: "access", label: "Staff & roles", keepDays: 365 * 3 },
  { key: "accounting", label: "Accounting", keepDays: 365 * 7 },
] as const;

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number]["key"];

export const ACTIVITY_CATEGORY_KEYS = ACTIVITY_CATEGORIES.map(c => c.key) as [ActivityCategory, ...ActivityCategory[]];

export const activityCategoryLabel = (key: string) => ACTIVITY_CATEGORIES.find(c => c.key === key)?.label ?? key;

/** "90 days", "1 year", "7 years". */
export function keepText(days: number): string {
  if (days < 365) return `${days} days`;
  const years = Math.round(days / 365);
  return `${years} ${years === 1 ? "year" : "years"}`;
}
