// Payment pages: admin-built public pages that collect money through the
// payment gateway (events, picnics, dues, donations). Prices are always taken
// from the page as stored, never from the browser.
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import type { PagePayment, PaymentPage, Prisma } from "@/lib/generated/prisma";
import { ApiError } from "@/lib/server/http/errors";
import { logger } from "@/lib/server/logger";
import { sendMail } from "@/lib/server/mail/mailer";
import { chargeFor, getActiveGateway, getGatewayConfig, isTestTran, tranMark } from "@/features/payment/gateway";
import { chargeNote } from "@/features/payment/service";
import { recordOnlineIncome } from "@/features/accounting/service";
import { createCheckout, type ValidatedPayment } from "@/features/payment/moneybag";
import { formatPaymentRef, type PayField, type PayOption, type PayPageClosedReason } from "@/lib/shared/paypage";
import type { PayerDto, MemberPaymentDto, MemberPaymentsResponse, PagePaymentDto, PayPageDto, PayPageStats, PublicPayPageDto } from "@/types/api";
import type { SavePayPageInput, SubmitPayPageInput } from "./schema";
import { getCardView } from "./card";

/** Transaction ids of page payments start with this, so gateway callbacks can tell them from membership fees. */
const TRAN_PREFIX = "PG";
export const isPagePaymentTran = (tranId: string | null | undefined) => Boolean(tranId && tranId.startsWith(TRAN_PREFIX));

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const optionsOf = (p: PaymentPage) => (Array.isArray(p.options) ? (p.options as unknown as PayOption[]) : []);
/** Calendar day in Bangladesh, e.g. "2026-12-23" (sortable). */
const dhakaDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(d);
const fieldsOf = (p: PaymentPage) => (Array.isArray(p.fields) ? (p.fields as unknown as PayField[]) : []);

// ---------------------------------------------------------------------------
// Mapping

export function toPayPageDto(p: PaymentPage, stats?: PayPageStats): PayPageDto {
  const s = stats ?? { paidCount: 0, paidQuantity: 0, paidAmount: 0 };
  const state = !p.isOpen ? "off" : p.closesAt && p.closesAt.getTime() < Date.now() ? "deadline" : p.maxQuantity !== null && s.paidQuantity >= p.maxQuantity ? "full" : "open";
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    coverImage: p.coverImage ?? null,
    description: p.description,
    options: optionsOf(p),
    fields: fieldsOf(p),
    allowQuantity: p.allowQuantity,
    membersOnly: p.membersOnly,
    isOpen: p.isOpen,
    closesAt: iso(p.closesAt),
    maxQuantity: p.maxQuantity ?? null,
    thankYou: p.thankYou,
    category: p.category,
    eventDate: iso(p.eventDate),
    venue: p.venue,
    cardTemplateId: p.cardTemplateId ?? null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    stats: s,
    state,
  };
}

type Item = { optionId: string; label: string; amount: number; qty: number };
type Answer = { fieldId: string; label: string; value: string };

/** 32 hex characters: the secret part of a card link and of its QR code. */
export const newCardToken = () => randomBytes(16).toString("hex");

/** Link to a payment's card: only once it is paid, and only when its page hands out cards. */
export const cardUrlFor = (x: Pick<PagePayment, "status" | "cardToken">, pageHasCard: boolean) =>
  pageHasCard && x.status === "PAID" && x.cardToken ? `/card/${x.cardToken}` : null;

export function toPagePaymentDto(x: PagePayment, pageHasCard = false): PagePaymentDto {
  return {
    id: x.id,
    ref: x.ref ?? "",
    name: x.name,
    phone: x.phone,
    email: x.email ?? null,
    memberId: x.memberId ?? null,
    items: (Array.isArray(x.items) ? (x.items as unknown as Item[]) : []).map(i => ({ label: i.label, amount: i.amount, qty: i.qty })),
    answers: (Array.isArray(x.answers) ? (x.answers as unknown as Answer[]) : []).map(a => ({ label: a.label, value: a.value })),
    quantity: x.quantity,
    amount: x.amount,
    status: x.status,
    tranId: x.tranId ?? null,
    channel: x.channel ?? null,
    paidAt: iso(x.paidAt),
    createdAt: x.createdAt.toISOString(),
    cardToken: x.cardToken ?? null,
    cardUrl: cardUrlFor(x, pageHasCard),
    checkedInAt: iso(x.checkedInAt),
  };
}

/** Payments made before cards existed have no token yet: give paid ones a token. */
async function withCardTokens<T extends PagePayment>(rows: T[]): Promise<T[]> {
  for (const r of rows) {
    if (r.status !== "PAID" || r.cardToken) continue;
    const cardToken = newCardToken();
    await prisma.pagePayment.update({ where: { id: r.id }, data: { cardToken } });
    r.cardToken = cardToken;
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Dashboard

async function statsFor(pageIds: number[]): Promise<Map<number, PayPageStats>> {
  const rows = await prisma.pagePayment.groupBy({
    by: ["pageId"],
    where: { pageId: { in: pageIds }, status: "PAID" },
    _count: { _all: true },
    _sum: { quantity: true, amount: true },
  });
  return new Map(rows.map(r => [r.pageId, { paidCount: r._count._all, paidQuantity: r._sum.quantity ?? 0, paidAmount: r._sum.amount ?? 0 }]));
}

export async function listPayPages(): Promise<PayPageDto[]> {
  const pages = await prisma.paymentPage.findMany({ orderBy: { createdAt: "desc" } });
  const stats = await statsFor(pages.map(p => p.id));
  return pages.map(p => toPayPageDto(p, stats.get(p.id)));
}

export async function getPayPage(id: number): Promise<PayPageDto> {
  const page = await prisma.paymentPage.findUnique({ where: { id } });
  if (!page) throw ApiError.notFound("Payment page not found");
  return toPayPageDto(page, (await statsFor([id])).get(id));
}

function pageData(input: SavePayPageInput) {
  return {
    slug: input.slug,
    title: input.title,
    coverImage: input.coverImage ?? null,
    description: input.description,
    options: input.options as unknown as Prisma.InputJsonValue,
    fields: input.fields as unknown as Prisma.InputJsonValue,
    allowQuantity: input.allowQuantity,
    membersOnly: input.membersOnly,
    isOpen: input.isOpen,
    closesAt: input.closesAt,
    maxQuantity: input.maxQuantity,
    thankYou: input.thankYou,
    category: input.category,
    eventDate: input.eventDate,
    venue: input.venue,
    cardTemplateId: input.cardTemplateId,
  };
}

async function assertCardTemplate(id: number | null) {
  if (id && !(await prisma.cardTemplate.findUnique({ where: { id }, select: { id: true } }))) {
    throw ApiError.badRequest("The chosen card template no longer exists.");
  }
}

async function assertSlugFree(slug: string, exceptId?: number) {
  const taken = await prisma.paymentPage.findUnique({ where: { slug }, select: { id: true } });
  if (taken && taken.id !== exceptId) throw ApiError.conflict(`Another payment page already uses the link name "${slug}".`);
}

export async function createPayPage(input: SavePayPageInput, createdById: number): Promise<PayPageDto> {
  await assertSlugFree(input.slug);
  await assertCardTemplate(input.cardTemplateId);
  const page = await prisma.paymentPage.create({ data: { ...pageData(input), createdById } });
  return toPayPageDto(page);
}

export async function updatePayPage(id: number, input: SavePayPageInput): Promise<PayPageDto> {
  if (!(await prisma.paymentPage.findUnique({ where: { id }, select: { id: true } }))) throw ApiError.notFound("Payment page not found");
  await assertSlugFree(input.slug, id);
  await assertCardTemplate(input.cardTemplateId);
  await prisma.paymentPage.update({ where: { id }, data: pageData(input) });
  return getPayPage(id);
}

/** Pages that already took a submission are kept for the record: close them instead. */
export async function deletePayPage(id: number): Promise<void> {
  const used = await prisma.pagePayment.count({ where: { pageId: id } });
  if (used > 0) throw ApiError.conflict("This page already has payments or submissions, so it can't be deleted. Switch it off instead.");
  await prisma.paymentPage.delete({ where: { id } });
}

export async function listPagePayments(pageId: number): Promise<PagePaymentDto[]> {
  const page = await prisma.paymentPage.findUnique({ where: { id: pageId }, select: { cardTemplateId: true } });
  const rows = await withCardTokens(await prisma.pagePayment.findMany({ where: { pageId }, orderBy: { createdAt: "desc" }, take: 5000 }));
  return rows.map(r => toPagePaymentDto(r, Boolean(page?.cardTemplateId)));
}

// ---------------------------------------------------------------------------
// Public page

async function paidQuantity(pageId: number): Promise<number> {
  const r = await prisma.pagePayment.aggregate({ where: { pageId, status: "PAID" }, _sum: { quantity: true } });
  return r._sum.quantity ?? 0;
}

async function availability(page: PaymentPage): Promise<{ closedReason: PayPageClosedReason; spotsLeft: number | null }> {
  const spotsLeft = page.maxQuantity === null ? null : Math.max(0, page.maxQuantity - (await paidQuantity(page.id)));
  let closedReason: PayPageClosedReason = null;
  if (!page.isOpen) closedReason = "closed";
  else if (page.closesAt && page.closesAt.getTime() < Date.now()) closedReason = "deadline";
  else if (spotsLeft === 0) closedReason = "full";
  else if (!(await getActiveGateway())) closedReason = "gateway";
  return { closedReason, spotsLeft };
}

export async function getPublicPayPage(slug: string): Promise<PublicPayPageDto> {
  const page = await prisma.paymentPage.findUnique({ where: { slug } });
  if (!page) throw ApiError.notFound("This page does not exist.");
  const { closedReason, spotsLeft } = await availability(page);
  return {
    slug: page.slug,
    title: page.title,
    coverImage: page.coverImage ?? null,
    description: page.description,
    options: optionsOf(page),
    fields: fieldsOf(page),
    allowQuantity: page.allowQuantity,
    membersOnly: page.membersOnly,
    closesAt: iso(page.closesAt),
    closedReason,
    spotsLeft,
  };
}

const CLOSED_MESSAGE: Record<Exclude<PayPageClosedReason, null>, string> = {
  closed: "This page is not taking payments right now.",
  deadline: "The last date for this has passed.",
  full: "All places are taken.",
  gateway: "Online payment is not available right now. Please try again later.",
};

function newTranId(paymentId: number, mark: string): string {
  return `${TRAN_PREFIX}${paymentId}${mark}${Date.now().toString(36)}${randomBytes(3).toString("hex")}`.toUpperCase();
}

/**
 * Work out what a submission costs and check its answers, from the page as
 * stored (prices never come from the browser). Throws a 400 with a message
 * the visitor can act on.
 */
export function pricePayment(page: PaymentPage, input: SubmitPayPageInput, spotsLeft: number | null): { items: Item[]; answers: Answer[]; quantity: number; amount: number } {
  // Price the request from the stored options.
  const options = optionsOf(page);
  const requested = page.allowQuantity ? input.items : input.items.slice(0, 1).map(i => ({ ...i, qty: 1 }));
  const items: Item[] = [];
  for (const r of requested) {
    const opt = options.find(o => o.id === r.optionId);
    if (!opt) throw ApiError.badRequest("One of the chosen options is no longer available. Please reload the page.");
    if (items.some(i => i.optionId === opt.id)) throw ApiError.badRequest("An option was chosen twice.");
    items.push({ optionId: opt.id, label: opt.label, amount: opt.amount, qty: r.qty });
  }
  const quantity = items.reduce((n, i) => n + i.qty, 0);
  const amount = items.reduce((n, i) => n + i.qty * i.amount, 0);
  if (spotsLeft !== null && quantity > spotsLeft) throw ApiError.badRequest(`Only ${spotsLeft} place${spotsLeft === 1 ? "" : "s"} left.`);

  // The page's own questions.
  const answers: Answer[] = [];
  for (const f of fieldsOf(page)) {
    const value = (input.answers[f.id] ?? "").trim();
    if (!value) {
      if (f.required) throw ApiError.badRequest(`${f.label} is required.`);
      continue;
    }
    if (f.type === "select" && !f.choices.includes(value)) throw ApiError.badRequest(`Choose one of the options for ${f.label}.`);
    if (f.type === "number" && !/^-?\d+(\.\d+)?$/.test(value)) throw ApiError.badRequest(`${f.label} must be a number.`);
    if (f.type === "phone" && value.replace(/\D/g, "").length < 10) throw ApiError.badRequest(`${f.label} must be a valid phone number.`);
    answers.push({ fieldId: f.id, label: f.label, value });
  }
  return { items, answers, quantity, amount };
}

/**
 * Why a member may not pay for events yet; null when they may. Only approved
 * members (fee paid, application approved by PNS) take part in events.
 */
function eventBlock(u: { status: string; paymentStatus: string }): string | null {
  if (u.paymentStatus !== "PAID") return "Only approved members can join. Please pay your membership fee first.";
  if (u.status === "PENDING") return "Only approved members can join. Your application is waiting for approval.";
  if (u.status !== "APPROVED") return "Only approved members can join.";
  return null;
}

/** Who a payment is made as: the logged-in member's own profile. */
export async function getPayer(memberId: number): Promise<PayerDto | null> {
  const u = await prisma.user.findUnique({
    where: { id: memberId },
    select: { ownerNameEnglish: true, contactNumber: true, email: true, pnsId: true, status: true, paymentStatus: true },
  });
  return u ? { name: u.ownerNameEnglish, phone: u.contactNumber, email: u.email || null, pnsId: u.pnsId, blocked: eventBlock(u) } : null;
}

/**
 * Save a member's submission (unpaid) and open a gateway checkout for it.
 * Only logged-in members pay; their name, phone and email come from their
 * profile. Returns the gateway URL to send them to.
 */
export async function submitPayPage(
  slug: string,
  input: SubmitPayPageInput,
  member: { id: number },
  origin: string,
  siteName: string
): Promise<{ paymentUrl: string; ref: string }> {
  const page = await prisma.paymentPage.findUnique({ where: { slug } });
  if (!page) throw ApiError.notFound("This page does not exist.");
  const { closedReason, spotsLeft } = await availability(page);
  if (closedReason) throw ApiError.forbidden(CLOSED_MESSAGE[closedReason]);
  const payer = await getPayer(member.id);
  if (!payer) throw ApiError.unauthorized("Please log in again to pay.");
  if (payer.blocked) throw ApiError.forbidden(payer.blocked);

  const { items, answers, quantity, amount } = pricePayment(page, input, spotsLeft);

  const gw = await getActiveGateway();
  if (!gw) throw ApiError.forbidden(CLOSED_MESSAGE.gateway);

  const created = await prisma.pagePayment.create({
    data: {
      pageId: page.id,
      name: payer.name,
      phone: payer.phone,
      email: payer.email,
      memberId: member.id,
      items: items as unknown as Prisma.InputJsonValue,
      answers: answers as unknown as Prisma.InputJsonValue,
      quantity,
      amount,
      cardToken: newCardToken(),
    },
  });
  const ref = formatPaymentRef(created.id, created.createdAt);
  await prisma.pagePayment.update({ where: { id: created.id }, data: { ref } });
  return openCheckout(gw, { id: created.id, ref, amount }, input.method, page, payer, origin, siteName);
}

/** A new gateway checkout (with a new transaction id) for a saved payment. */
async function openCheckout(
  gw: NonNullable<Awaited<ReturnType<typeof getActiveGateway>>>,
  payment: { id: number; ref: string; amount: number },
  methodId: string | null | undefined,
  page: PaymentPage,
  payer: PayerDto,
  origin: string,
  siteName: string
): Promise<{ paymentUrl: string; ref: string }> {
  // The gateway's charge for the chosen way of paying goes on top; `amount` stays what the society receives.
  const { charge } = chargeFor(gw, payment.amount, methodId);
  const tranId = newTranId(payment.id, tranMark(gw));
  await prisma.pagePayment.update({ where: { id: payment.id }, data: { tranId, charge } });
  const cb = `${origin}/api/payments/moneybag`;
  const o = `?o=${encodeURIComponent(tranId)}`;
  const paymentUrl = await createCheckout(gw, {
    tranId,
    amount: payment.amount + charge,
    productName: `${siteName}: ${page.title}`.slice(0, 250),
    customer: { name: payer.name, email: payer.email ?? "no-reply@example.com", phone: payer.phone, address: "Purbachal" },
    urls: { success: `${cb}/success${o}`, fail: `${cb}/fail${o}`, cancel: `${cb}/cancel${o}`, ipn: `${cb}/ipn${o}` },
    ref: payment.ref,
  });
  return { paymentUrl, ref: payment.ref };
}

/**
 * Pay a member's own unpaid payment again (from their profile), straight to the
 * gateway: same choices and amount, no form to fill in again.
 */
export async function resumePagePayment(paymentId: number, memberId: number, origin: string, siteName: string, methodId?: string | null): Promise<{ paymentUrl: string; ref: string }> {
  const payment = await prisma.pagePayment.findUnique({ where: { id: paymentId }, include: { page: true } });
  if (!payment || payment.memberId !== memberId) throw ApiError.notFound("This payment was not found.");
  if (payment.status === "PAID") throw ApiError.conflict("This is already paid.");
  const { closedReason, spotsLeft } = await availability(payment.page);
  if (closedReason) throw ApiError.forbidden(CLOSED_MESSAGE[closedReason]);
  if (spotsLeft !== null && payment.quantity > spotsLeft) throw ApiError.forbidden(CLOSED_MESSAGE.full);
  const payer = await getPayer(memberId);
  if (!payer) throw ApiError.unauthorized("Please log in again to pay.");
  if (payer.blocked) throw ApiError.forbidden(payer.blocked);
  const gw = await getActiveGateway();
  if (!gw) throw ApiError.forbidden(CLOSED_MESSAGE.gateway);
  const ref = payment.ref ?? formatPaymentRef(payment.id, payment.createdAt);
  if (!payment.ref) await prisma.pagePayment.update({ where: { id: payment.id }, data: { ref } });
  return openCheckout(gw, { id: payment.id, ref, amount: payment.amount }, methodId, payment.page, payer, origin, siteName);
}

// ---------------------------------------------------------------------------
// Gateway callbacks

/** Income head used for pages without a category. */
export const DEFAULT_ONLINE_HEAD = "Online collections";

/**
 * Put a paid page payment into the society's books: an income voucher in the
 * account chosen for online payments, under the head named after the page's
 * category. Safe to call again (one voucher per transaction). Never throws:
 * a bookkeeping problem must not undo a real payment.
 */
export async function bookPagePayment(payment: PagePayment & { page: PaymentPage }): Promise<string | null> {
  try {
    const gw = await getGatewayConfig();
    if (!gw.incomeAccountId || !payment.tranId || isTestTran(payment.tranId) || payment.status !== "PAID") return null;
    const items = (Array.isArray(payment.items) ? (payment.items as unknown as Item[]) : []).map(i => (i.qty > 1 ? `${i.label} × ${i.qty}` : i.label)).join(", ");
    return await recordOnlineIncome({
      accountId: gw.incomeAccountId,
      headName: payment.page.category || DEFAULT_ONLINE_HEAD,
      amount: payment.amount,
      partyName: payment.name,
      reference: payment.tranId,
      description: `${payment.page.title}: ${items}. Paid online${payment.channel ? ` (${payment.channel})` : ""}. ${payment.ref ?? ""}${chargeNote(payment.charge)}`.trim(),
      memberId: payment.memberId,
    });
  } catch (err) {
    logger.error("Could not record a page payment in the books", { paymentId: payment.id, error: String(err) });
    return null;
  }
}

/** Record every paid page payment that is not in the books yet (e.g. paid before an account was chosen). */
export async function bookUnrecordedPagePayments(): Promise<number> {
  const paid = await prisma.pagePayment.findMany({ where: { status: "PAID", tranId: { not: null } }, include: { page: true }, orderBy: { paidAt: "asc" }, take: 5000 });
  if (paid.length === 0) return 0;
  const booked = await prisma.voucher.findMany({ where: { type: "INCOME", status: { not: "VOID" }, reference: { in: paid.map(p => p.tranId as string) } }, select: { reference: true } });
  const have = new Set(booked.map(v => v.reference));
  let n = 0;
  for (const p of paid) if (!have.has(p.tranId) && (await bookPagePayment(p))) n++;
  return n;
}

export type PagePaymentOutcome = {
  payment: PagePayment | null;
  slug: string | null;
  paid: boolean;
  /** Set when it is paid and its page hands out a card: lets the result page offer the download. */
  cardToken?: string | null;
};

/** Record a gateway-validated payment. Safe to call twice (success redirect + IPN). */
export async function confirmPagePayment(v: ValidatedPayment, siteName: string, origin = ""): Promise<PagePaymentOutcome> {
  const payment = await prisma.pagePayment.findUnique({ where: { tranId: v.tranId }, include: { page: true } });
  if (!payment) {
    logger.warn("Page payment for an unknown transaction", { tranId: v.tranId });
    return { payment: null, slug: null, paid: false };
  }
  const slug = payment.page.slug;
  const cardToken = payment.page.cardTemplateId ? (payment.cardToken ?? null) : null;
  if (payment.status === "PAID") {
    // The second callback (redirect + IPN) retries the books in case the first attempt failed.
    await bookPagePayment(payment);
    return { payment, slug, paid: true, cardToken };
  }
  if (v.currency !== "BDT" || v.amount + 0.001 < payment.amount + payment.charge) {
    logger.warn("Page payment amount mismatch", { paymentId: payment.id, amount: v.amount, expected: payment.amount + payment.charge, currency: v.currency });
    return { payment, slug, paid: false };
  }
  const res = await prisma.pagePayment.updateMany({
    where: { id: payment.id, status: { not: "PAID" } },
    data: { status: "PAID", valId: v.valId, channel: v.channel || null, paidAt: new Date() },
  });
  const channel = v.channel || null;
  await bookPagePayment({ ...payment, status: "PAID", channel });
  if (res.count === 1 && payment.email) {
    const items = (payment.items as unknown as Item[]).map(i => `${i.label} × ${i.qty}`).join(", ");
    const cardLink = cardToken && origin ? `${origin}/card/${cardToken}` : "";
    await sendMail({
      to: payment.email,
      subject: `Payment received: ${payment.page.title}`,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#12241D;max-width:520px"><p>Dear ${escapeHtml(payment.name)},</p><p>We received your payment of <b>BDT ${(payment.amount + payment.charge).toLocaleString("en-IN")}</b> for <b>${escapeHtml(payment.page.title)}</b> (${escapeHtml(items)}).</p><p>Your reference number is <b>${escapeHtml(payment.ref ?? "")}</b>. Please keep it.</p>${cardLink ? `<p style="margin:22px 0"><a href="${escapeHtml(cardLink)}" style="background:#1F6B4F;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Download your card</a></p><p style="color:#5B6B64;font-size:13px">Bring the card with you (on your phone or printed). Anyone with this link can open it, so don't share it.</p>` : ""}<p>${escapeHtml(payment.page.thankYou)}</p><p>${escapeHtml(siteName)}</p></div>`,
      text: `Dear ${payment.name},\n\nWe received your payment of BDT ${payment.amount + payment.charge} for ${payment.page.title} (${items}).\nReference: ${payment.ref}\n${cardLink ? `\nYour card: ${cardLink}\n` : ""}\n${payment.page.thankYou}\n\n${siteName}`,
    }).catch(err => logger.error("Page payment email failed", { paymentId: payment.id, error: String(err) }));
  }
  return { payment, slug, paid: true, cardToken };
}

export async function markPagePaymentFailed(tranId: string): Promise<PagePaymentOutcome> {
  const payment = await prisma.pagePayment.findUnique({ where: { tranId }, include: { page: true } });
  if (!payment) return { payment: null, slug: null, paid: false };
  if (payment.status !== "PAID") await prisma.pagePayment.update({ where: { id: payment.id }, data: { status: "FAILED" } });
  return { payment, slug: payment.page.slug, paid: payment.status === "PAID" };
}

/** What the result page shows for a reference (after the gateway sends the visitor back). */
export async function getPaymentReceipt(
  ref: string,
  cardToken?: string | null
): Promise<{ title: string; slug: string; thankYou: string; amount: number; status: PagePayment["status"]; cardUrl: string | null } | null> {
  const payment = await prisma.pagePayment.findUnique({ where: { ref }, include: { page: true } });
  if (!payment) return null;
  // The reference alone is guessable, so the card link is given only to someone who already holds its token.
  const cardUrl = cardToken && cardToken === payment.cardToken ? cardUrlFor(payment, Boolean(payment.page.cardTemplateId)) : null;
  return { title: payment.page.title, slug: payment.page.slug, thankYou: payment.page.thankYou, amount: payment.amount + (payment.status === "PAID" ? payment.charge : 0), status: payment.status, cardUrl };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ---------------------------------------------------------------------------
// A member's payment history

/**
 * Everything one member has paid: the membership fee, then each payment made
 * on a payment page while logged in. Newest first. A page the member started
 * to pay for but never finished appears once, as unpaid, so they can pay it.
 */
export async function listMemberPayments(memberId: number): Promise<MemberPaymentsResponse> {
  const user = await prisma.user.findUnique({ where: { id: memberId } });
  if (!user) throw ApiError.notFound("Member not found.");
  const all = await prisma.pagePayment.findMany({
    where: { memberId },
    include: { page: { select: { title: true, slug: true, cardTemplateId: true, eventDate: true, venue: true } } },
    orderBy: { createdAt: "desc" },
  });
  const paid = await withCardTokens(all.filter(x => x.status === "PAID"));
  const settled = new Set(paid.map(x => x.pageId));
  const open = all.filter(x => {
    if (settled.has(x.pageId)) return false;
    settled.add(x.pageId);
    return true;
  });
  const rows = [...paid, ...open];

  const today = dhakaDay(new Date());
  const payments: MemberPaymentDto[] = [];
  for (const x of rows) {
    const cardUrl = cardUrlFor(x, Boolean(x.page.cardTemplateId));
    // Until the event day is over in Bangladesh (no date = still upcoming).
    const upcoming = !x.page.eventDate || dhakaDay(x.page.eventDate) >= today;
    payments.push({
      key: `page-${x.id}`,
      kind: "page",
      title: x.page.title,
      detail:
        (Array.isArray(x.items) ? (x.items as unknown as Item[]) : [])
          .map(i => (i.qty > 1 ? `${i.label} × ${i.qty}` : i.label))
          .join(", ") || null,
      ref: x.ref ?? null,
      // What the member paid, charge included; an unpaid one shows its price.
      amount: x.amount + (x.status === "PAID" ? x.charge : 0),
      status: x.status,
      channel: x.channel ?? null,
      tranId: x.tranId ?? null,
      date: (x.paidAt ?? x.createdAt).toISOString(),
      cardUrl,
      event: x.page.cardTemplateId ? { date: x.page.eventDate?.toISOString() ?? null, venue: x.page.venue, upcoming } : null,
      card: cardUrl && upcoming && x.cardToken ? await getCardView(x.cardToken) : null,
      payUrl: x.status === "PAID" ? null : `/pay/${x.page.slug}`,
      paymentId: x.status === "PAID" ? null : x.id,
    });
  }
  payments.push({
    key: "membership",
    kind: "membership",
    title: "Membership fee",
    detail: null,
    ref: user.applicationRef ?? null,
    amount: user.membershipFee + (user.paymentStatus === "PAID" ? user.paymentCharge : 0),
    status: user.paymentStatus,
    channel: user.paymentChannel ?? (user.paymentMethod === "ONLINE" ? null : user.paymentMethod),
    tranId: user.paymentTranId ?? user.bkashTransactionId ?? user.bankAccountNumberFrom ?? null,
    date: (user.paidAt ?? user.createdAt).toISOString(),
    cardUrl: null,
    event: null,
    card: null,
    payUrl: null,
    paymentId: null,
  });
  payments.sort((a, b) => b.date.localeCompare(a.date));
  return { payments, totalPaid: payments.reduce((sum, p) => sum + (p.status === "PAID" ? p.amount : 0), 0) };
}
