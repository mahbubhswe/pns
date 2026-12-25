// Which API calls go in the activity log, and how each one reads.
// Every change (POST / PUT / PATCH / DELETE) made by staff is logged: the ones
// listed here with a clear sentence, anything else by its address, so a new
// route can never go unlogged by accident.
import type { ActivityCategory } from "@/lib/shared/activity";

export type ActorKind = "staff" | "member" | "visitor";
export type TargetType =
  | "member" | "staff" | "role" | "post" | "voucher" | "account" | "head"
  | "committee" | "document" | "paypage" | "cardTemplate" | "card";

export type ActivityRule = {
  method: string;
  /** Route path as in app/api, e.g. /api/memberships/[id]. */
  path: string;
  category: ActivityCategory;
  summary: string;
  actor: ActorKind;
  /** The record it happens to, named from the `[id]` / `[token]` part of the path. */
  target?: TargetType;
  /** Also log refused attempts (wrong password, no permission). */
  logFailures?: boolean;
};

const r = (method: string, path: string, category: ActivityCategory, summary: string, actor: ActorKind, target?: TargetType, logFailures = false): ActivityRule => ({
  method, path, category, summary, actor, target, logFailures,
});

export const ACTIVITY_RULES: ActivityRule[] = [
  // Logins
  r("POST", "/api/admin/login", "auth", "Staff login", "visitor", undefined, true),
  r("POST", "/api/admin/logout", "auth", "Staff logout", "staff"),
  r("POST", "/api/admin/setup", "access", "Created the first admin account", "visitor"),
  r("POST", "/api/auth/login", "auth", "Member login", "visitor", undefined, true),
  r("POST", "/api/auth/logout", "auth", "Member logout", "member"),
  r("POST", "/api/auth/password/forgot", "auth", "Asked for a password reset link", "visitor"),
  r("POST", "/api/auth/password/reset", "auth", "Set a new password", "visitor", undefined, true),
  r("POST", "/api/admin/impersonate/member/[id]", "access", "Logged in as a member", "staff", "member", true),
  r("POST", "/api/admin/impersonate/staff/[id]", "access", "Logged in as a staff user", "staff", "staff", true),
  r("POST", "/api/admin/impersonate/stop", "access", "Left a 'log in as' session", "staff"),

  // Members
  r("POST", "/api/auth/register", "members", "Submitted a membership application", "visitor"),
  r("POST", "/api/memberships", "members", "Imported members", "staff"),
  r("PATCH", "/api/memberships/[id]", "members", "Changed a member's status", "staff", "member"),
  r("DELETE", "/api/memberships/[id]", "members", "Deleted a member", "staff", "member"),
  r("POST", "/api/memberships/[id]/documents", "members", "Uploaded a member's document", "staff", "member"),
  r("POST", "/api/memberships/[id]/documents/link", "members", "Added a member's document from a link", "staff", "member"),
  r("POST", "/api/memberships/[id]/password-link", "members", "Created a password set-up link", "staff", "member"),
  r("PUT", "/api/memberships/[id]/password", "members", "Set a member's password", "staff", "member"),
  r("PUT", "/api/memberships/[id]/email", "members", "Changed a member's email", "staff", "member"),
  r("POST", "/api/memberships/delete", "members", "Deleted several members", "staff"),
  r("POST", "/api/profile/photo", "members", "Changed their profile photo", "member"),

  // Accounting
  r("POST", "/api/accounting/vouchers", "accounting", "Recorded a voucher", "staff"),
  r("PATCH", "/api/accounting/vouchers/[id]", "accounting", "Edited a voucher", "staff", "voucher"),
  r("POST", "/api/accounting/vouchers/[id]/void", "accounting", "Voided a voucher", "staff", "voucher"),
  r("POST", "/api/accounting/accounts", "accounting", "Added a fund account", "staff"),
  r("PATCH", "/api/accounting/accounts/[id]", "accounting", "Changed a fund account", "staff", "account"),
  r("DELETE", "/api/accounting/accounts/[id]", "accounting", "Deleted a fund account", "staff", "account"),
  r("POST", "/api/accounting/heads", "accounting", "Added a ledger head", "staff"),
  r("PATCH", "/api/accounting/heads/[id]", "accounting", "Changed a ledger head", "staff", "head"),
  r("DELETE", "/api/accounting/heads/[id]", "accounting", "Deleted a ledger head", "staff", "head"),
  r("POST", "/api/accounting/sync-member-fees", "accounting", "Synced membership fees into the books", "staff"),

  // Events & payments
  r("POST", "/api/admin/pay-pages", "payments", "Created a payment page", "staff"),
  r("PUT", "/api/admin/pay-pages/[id]", "payments", "Changed a payment page", "staff", "paypage"),
  r("DELETE", "/api/admin/pay-pages/[id]", "payments", "Deleted a payment page", "staff", "paypage"),
  r("POST", "/api/admin/card-templates", "payments", "Created a card design", "staff"),
  r("PUT", "/api/admin/card-templates/[id]", "payments", "Changed a card design", "staff", "cardTemplate"),
  r("DELETE", "/api/admin/card-templates/[id]", "payments", "Deleted a card design", "staff", "cardTemplate"),
  r("POST", "/api/admin/checkin/[token]", "payments", "Checked a card in", "staff", "card"),
  r("DELETE", "/api/admin/checkin/[token]", "payments", "Removed a check-in", "staff", "card"),
  r("POST", "/api/admin/checkin/[token]/reissue", "payments", "Reissued a card", "staff", "card"),
  r("POST", "/api/admin/gate/[id]", "payments", "Scanned a card at the gate", "staff", "paypage"),
  r("POST", "/api/pay/[slug]", "payments", "Started an event payment", "member"),
  r("POST", "/api/profile/payments/[id]/pay", "payments", "Paid an unpaid event payment again", "member"),

  // Content
  r("POST", "/api/admin/posts", "content", "Wrote a post", "staff"),
  r("PATCH", "/api/admin/posts/[id]", "content", "Edited a post", "staff", "post"),
  r("DELETE", "/api/admin/posts/[id]", "content", "Deleted a post", "staff", "post"),
  r("POST", "/api/admin/committee", "content", "Added a committee member", "staff"),
  r("PATCH", "/api/admin/committee/[id]", "content", "Changed a committee member", "staff", "committee"),
  r("DELETE", "/api/admin/committee/[id]", "content", "Removed a committee member", "staff", "committee"),
  r("POST", "/api/admin/documents", "content", "Uploaded a document", "staff"),
  r("PATCH", "/api/admin/documents/[id]", "content", "Changed a document", "staff", "document"),
  r("DELETE", "/api/admin/documents/[id]", "content", "Deleted a document", "staff", "document"),
  r("POST", "/api/dashboard/previews", "content", "Uploaded the registration guideline", "staff"),

  // Settings
  r("PATCH", "/api/admin/settings", "settings", "Changed site settings", "staff"),
  r("PUT", "/api/admin/mail", "settings", "Changed the email settings", "staff"),
  r("POST", "/api/admin/mail/test", "settings", "Sent a test email", "staff"),
  r("POST", "/api/admin/mail/gmail", "settings", "Started connecting a Gmail account", "staff"),
  r("DELETE", "/api/admin/mail/gmail", "settings", "Disconnected the Gmail account", "staff"),
  r("PUT", "/api/admin/payment-gateway", "settings", "Changed the payment gateway settings", "staff"),

  // Staff & roles
  r("POST", "/api/admin/users", "access", "Added a staff user", "staff"),
  r("PATCH", "/api/admin/users/[id]", "access", "Changed a staff user", "staff", "staff"),
  r("DELETE", "/api/admin/users/[id]", "access", "Deleted a staff user", "staff", "staff"),
  r("POST", "/api/admin/roles", "access", "Created a role", "staff"),
  r("PATCH", "/api/admin/roles/[id]", "access", "Changed a role", "staff", "role"),
  r("DELETE", "/api/admin/roles/[id]", "access", "Deleted a role", "staff", "role"),
];

/** Never logged: gateway callbacks, public lookups and file uploads that belong to another action. */
const IGNORED = ["/api/payments/", "/api/applications/track", "/api/admin/upload"];

/** Staff areas: a change here that has no rule yet is still logged, by its address. */
const STAFF_AREAS: Array<[string, ActivityCategory]> = [
  ["/api/accounting/", "accounting"],
  ["/api/memberships", "members"],
  ["/api/admin/", "settings"],
  ["/api/dashboard/", "content"],
];

const toRegex = (path: string) => new RegExp("^" + path.replace(/\[[^\]]+\]/g, "[^/]+") + "/?$");
const COMPILED = ACTIVITY_RULES.map(rule => ({ rule, re: toRegex(rule.path) }));

export function findActivityRule(method: string, pathname: string): ActivityRule | null {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  if (IGNORED.some(p => pathname.startsWith(p))) return null;
  const hit = COMPILED.find(c => c.rule.method === method && c.re.test(pathname));
  if (hit) return hit.rule;
  const area = STAFF_AREAS.find(([prefix]) => pathname.startsWith(prefix));
  return area ? { method, path: pathname, category: area[1], summary: `${method} ${pathname}`, actor: "staff" } : null;
}
