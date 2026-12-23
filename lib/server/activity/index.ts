// The activity log's writer. `route()` calls it around every API handler, so
// no route has to remember to log. It must never break the request it is
// recording: every failure here is swallowed and reported to the server log.
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma";
import { logger } from "@/lib/server/logger";
import { getAdminFromRequest, getMemberFromRequest } from "@/lib/server/auth/guards";
import { ACTIVITY_CATEGORIES } from "@/lib/shared/activity";
import { findActivityRule, type ActivityRule, type ActorKind, type TargetType } from "./rules";

export type ActivityActor = { type: ActorKind; id: number | null; name: string };
type Named = { id: string; name: string | null };

const noted = new WeakMap<object, ActivityActor>();

/**
 * Say who is acting when the request's cookies can't (a login, a new
 * application): `noteActor(req, { type: "staff", id, name })`.
 */
export function noteActor(req: NextRequest, actor: ActivityActor): void {
  noted.set(req, actor);
}

// ---------------------------------------------------------------- what was sent

const SECRET_KEY = /pass|secret|token|apikey|api_key|otp|^code$|^key$/i;
const MAX_JSON_BYTES = 64 * 1024;

/** A small, safe copy of a JSON body: secrets removed, long values cut. */
function tidy(value: unknown, depth = 0): unknown {
  if (value === null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") return value.length > 200 ? `${value.slice(0, 200)}…` : value;
  if (depth >= 3) return "…";
  if (Array.isArray(value)) return value.slice(0, 20).map(v => tidy(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 40)) out[k] = SECRET_KEY.test(k) ? "(hidden)" : tidy(v, depth + 1);
    return out;
  }
  return undefined;
}

async function sentJson(req: NextRequest): Promise<unknown> {
  if (!(req.headers.get("content-type") || "").includes("application/json")) return undefined;
  if (Number(req.headers.get("content-length") || 0) > MAX_JSON_BYTES) return undefined;
  try {
    return tidy(await req.clone().json());
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------- who and what

const memberName = (u: { ownerNameEnglish: string; pnsId: string | null; applicationRef: string | null }) =>
  [u.ownerNameEnglish, u.pnsId || u.applicationRef].filter(Boolean).join(" · ");

/** The record's name, read before the handler runs (a delete would lose it). */
async function nameTarget(type: TargetType, raw: string): Promise<Named> {
  if (type === "card") {
    // The path holds the card's secret; the log keeps the card number instead.
    const p = /^[a-f0-9]{32}$/.test(raw) ? await prisma.pagePayment.findUnique({ where: { cardToken: raw }, select: { ref: true, name: true } }) : null;
    return { id: p?.ref ?? "?", name: p ? `${p.name} · ${p.ref}` : null };
  }
  const id = Number(raw);
  if (!Number.isInteger(id)) return { id: raw, name: null };
  const where = { where: { id } };
  let name: string | null | undefined;
  if (type === "member") {
    const u = await prisma.user.findUnique({ ...where, select: { ownerNameEnglish: true, pnsId: true, applicationRef: true } });
    name = u && memberName(u);
  } else if (type === "staff") name = (await prisma.managementUser.findUnique({ ...where, select: { name: true } }))?.name;
  else if (type === "role") name = (await prisma.role.findUnique({ ...where, select: { name: true } }))?.name;
  else if (type === "post") name = (await prisma.post.findUnique({ ...where, select: { title: true } }))?.title;
  else if (type === "voucher") name = (await prisma.voucher.findUnique({ ...where, select: { voucherNo: true } }))?.voucherNo;
  else if (type === "account") name = (await prisma.fundAccount.findUnique({ ...where, select: { name: true } }))?.name;
  else if (type === "head") name = (await prisma.ledgerHead.findUnique({ ...where, select: { name: true } }))?.name;
  else if (type === "committee") name = (await prisma.committeeMember.findUnique({ ...where, select: { name: true } }))?.name;
  else if (type === "document") name = (await prisma.siteDocument.findUnique({ ...where, select: { title: true } }))?.title;
  else if (type === "paypage") name = (await prisma.paymentPage.findUnique({ ...where, select: { title: true } }))?.title;
  else if (type === "cardTemplate") name = (await prisma.cardTemplate.findUnique({ ...where, select: { name: true } }))?.name;
  return { id: String(id), name: name ?? null };
}

const staffName = async (id: number) => (await prisma.managementUser.findUnique({ where: { id }, select: { name: true } }))?.name ?? `Staff #${id}`;

async function whoIs(req: NextRequest, rule: ActivityRule): Promise<{ actor: ActivityActor; viaName: string | null }> {
  const said = noted.get(req);
  if (said) return { actor: said, viaName: null };
  if (rule.actor === "staff") {
    const c = getAdminFromRequest(req);
    if (c) return { actor: { type: "staff", id: c.sub, name: await staffName(c.sub) }, viaName: c.imp ? await staffName(c.imp) : null };
  }
  if (rule.actor === "member") {
    const c = getMemberFromRequest(req);
    if (c) {
      const u = await prisma.user.findUnique({ where: { id: c.sub }, select: { ownerNameEnglish: true, pnsId: true, applicationRef: true } });
      return { actor: { type: "member", id: c.sub, name: u ? memberName(u) : c.email }, viaName: c.imp ? await staffName(c.imp) : null };
    }
  }
  return { actor: { type: "visitor", id: null, name: "Visitor" }, viaName: null };
}

const ipOf = (req: NextRequest) =>
  (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || "").trim().slice(0, 64) || null;

// ---------------------------------------------------------------- clean-up

const DAY = 24 * 60 * 60 * 1000;
let lastCleanup = 0;

/** Remove entries older than their category keeps them. Runs at most once a day per server process. */
export async function cleanupActivity(now = Date.now()): Promise<number> {
  let removed = 0;
  for (const c of ACTIVITY_CATEGORIES) {
    if (c.keepDays === null) continue; // kept forever
    const res = await prisma.activityLog.deleteMany({ where: { category: c.key, createdAt: { lt: new Date(now - c.keepDays * DAY) } } });
    removed += res.count;
  }
  if (removed) logger.info("Activity log cleaned", { removed });
  return removed;
}

function cleanupSometimes(): void {
  if (Date.now() - lastCleanup < DAY) return;
  lastCleanup = Date.now();
  cleanupActivity().catch(err => logger.error("Activity log clean-up failed", { error: String(err) }));
}

// ---------------------------------------------------------------- recording

export type ActivityTicket = { finish(res: Response): Promise<void> };

/**
 * Called by `route()` before the handler; returns null for calls that are not
 * logged (reads, gateway callbacks). `finish` writes the entry.
 */
export function beginActivity(req: NextRequest, params: Record<string, unknown>): ActivityTicket | null {
  let rule: ActivityRule | null;
  try {
    rule = findActivityRule(req.method, req.nextUrl.pathname);
  } catch {
    return null;
  }
  if (!rule) return null;
  const found = rule;
  const quiet = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback);
  const sent = quiet(sentJson(req), undefined);
  const rawTarget = found.target ? String(params.id ?? params.token ?? "") : "";
  const target = found.target && rawTarget ? quiet(nameTarget(found.target, rawTarget), { id: found.target === "card" ? "?" : rawTarget, name: null }) : null;

  return {
    async finish(res) {
      try {
        const ok = res.status < 400;
        if (!ok && !found.logFailures) return;
        const [{ actor, viaName }, body, named] = await Promise.all([whoIs(req, found), sent, target]);
        const detail: Record<string, unknown> = {};
        if (body !== undefined) detail.sent = body;
        if (!ok) detail.error = await quiet(res.clone().json().then((j: { error?: string }) => j?.error ?? res.status), res.status);
        // A failed login is by whoever typed the email, not by a known person.
        const sentEmail = typeof (body as { email?: unknown })?.email === "string" ? (body as { email: string }).email : null;
        const actorName = actor.type === "visitor" && sentEmail ? sentEmail.slice(0, 120) : actor.name;
        await prisma.activityLog.create({
          data: {
            category: found.category,
            summary: found.summary,
            actorType: actor.type,
            actorId: actor.id,
            actorName,
            viaName,
            targetType: found.target ?? null,
            targetId: named?.id ?? null,
            targetName: named?.name ?? null,
            ok,
            detail: Object.keys(detail).length ? (detail as Prisma.InputJsonObject) : undefined,
            ip: ipOf(req),
          },
        });
        cleanupSometimes();
      } catch (err) {
        logger.error("Activity log write failed", { error: String(err) });
      }
    },
  };
}
