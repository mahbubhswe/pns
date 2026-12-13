// One payment's entry card, and checking it at the gate. The card is found by
// its secret token (in the card link and in the QR code printed on the card).
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import type { PagePayment, PaymentPage } from "@/lib/generated/prisma";
import { ApiError } from "@/lib/server/http/errors";
import { sanitizeCardFields, type CardData } from "@/lib/shared/card";
import type { CardViewDto, CheckinDto, GatePageDto, GateScanResponse, GateStats } from "@/types/api";

type Item = { label: string; qty: number };

const TOKEN = /^[a-f0-9]{32}$/;
const itemsText = (x: PagePayment) =>
  (Array.isArray(x.items) ? (x.items as unknown as Item[]) : []).map(i => (i.qty > 1 ? `${i.label} × ${i.qty}` : i.label)).join(", ");

const eventDateText = (d: Date | null) =>
  d ? new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" }).format(d) : "";

async function memberOf(memberId: number | null): Promise<{ pnsId: string | null; ownerPhoto: string | null } | null> {
  if (!memberId) return null;
  return prisma.user.findUnique({ where: { id: memberId }, select: { pnsId: true, ownerPhoto: true } });
}
const pnsIdOf = async (memberId: number | null) => (await memberOf(memberId))?.pnsId ?? null;

async function findPaid(token: string) {
  if (!TOKEN.test(token)) return null;
  const payment = await prisma.pagePayment.findUnique({ where: { cardToken: token }, include: { page: { include: { cardTemplate: true } } } });
  return payment && payment.status === "PAID" ? payment : null;
}

function cardData(x: PagePayment, page: PaymentPage, pnsId: string | null): CardData {
  return {
    name: x.name,
    memberId: pnsId ?? "",
    items: itemsText(x),
    quantity: `${x.quantity} ${x.quantity === 1 ? "person" : "people"}`,
    ref: x.ref ?? "",
    title: page.title,
    eventDate: eventDateText(page.eventDate),
    venue: page.venue,
    amount: `BDT ${x.amount.toLocaleString("en-IN")}`,
    phone: x.phone,
  };
}

/** What the public card page draws; null when there is no such paid card. */
export async function getCardView(token: string): Promise<CardViewDto | null> {
  const payment = await findPaid(token);
  const template = payment?.page.cardTemplate;
  if (!payment || !template) return null;
  return {
    token,
    title: payment.page.title,
    ref: payment.ref ?? "",
    template: {
      // Served from our own origin so the browser may save the drawn card as an image.
      background: template.background ? `/api/cards/${token}/background` : null,
      width: template.width,
      height: template.height,
      fields: sanitizeCardFields(template.fields),
    },
    data: cardData(payment, payment.page, await pnsIdOf(payment.memberId)),
  };
}

/** The stored URL of a card's background image (for the same-origin image route). */
export async function getCardBackground(token: string): Promise<string | null> {
  const payment = await findPaid(token);
  return payment?.page.cardTemplate?.background ?? null;
}

// ---------------------------------------------------------------------------
// Gate check-in

async function toCheckin(payment: PagePayment & { page: PaymentPage }): Promise<CheckinDto> {
  const member = await memberOf(payment.memberId);
  const by = payment.checkedInById ? await prisma.managementUser.findUnique({ where: { id: payment.checkedInById }, select: { name: true } }) : null;
  return {
    ref: payment.ref ?? "",
    title: payment.page.title,
    name: payment.name,
    phone: payment.phone,
    pnsId: member?.pnsId ?? null,
    photo: member?.ownerPhoto ?? null,
    items: itemsText(payment),
    quantity: payment.quantity,
    amount: payment.amount,
    paid: payment.status === "PAID",
    checkedInAt: payment.checkedInAt ? payment.checkedInAt.toISOString() : null,
    checkedInBy: by?.name ?? null,
  };
}

async function findForCheckin(token: string) {
  const payment = TOKEN.test(token) ? await prisma.pagePayment.findUnique({ where: { cardToken: token }, include: { page: true } }) : null;
  if (!payment) throw ApiError.notFound("This card is not in our records.");
  return payment;
}

export async function getCheckin(token: string): Promise<CheckinDto> {
  return toCheckin(await findForCheckin(token));
}

/** Mark a card as used. A second scan changes nothing and reports when it was first used. */
export async function checkIn(token: string, staffId: number): Promise<{ checkin: CheckinDto; already: boolean }> {
  const payment = await findForCheckin(token);
  if (payment.status !== "PAID") throw ApiError.conflict("This card is not paid for, so it can't be checked in.");
  const res = await prisma.pagePayment.updateMany({ where: { id: payment.id, checkedInAt: null }, data: { checkedInAt: new Date(), checkedInById: staffId } });
  return { checkin: await toCheckin(await findForCheckin(token)), already: res.count === 0 };
}

export async function undoCheckIn(token: string): Promise<CheckinDto> {
  const payment = await findForCheckin(token);
  await prisma.pagePayment.update({ where: { id: payment.id }, data: { checkedInAt: null, checkedInById: null } });
  return toCheckin(await findForCheckin(token));
}

/**
 * Give a payment a new card link and QR code; the old ones stop working at
 * once. For a card that was shared, lost or photographed by someone else.
 */
export async function reissueCard(token: string): Promise<string> {
  const payment = await findForCheckin(token);
  const cardToken = randomBytes(16).toString("hex");
  await prisma.pagePayment.update({ where: { id: payment.id }, data: { cardToken } });
  return cardToken;
}

// ---------------------------------------------------------------------------
// Unattended gate: a tablet at the entrance scans cards and lets people in

export async function gateStats(pageId: number): Promise<GateStats> {
  const page = await prisma.paymentPage.findUnique({ where: { id: pageId }, select: { title: true } });
  if (!page) throw ApiError.notFound("This event does not exist.");
  const [all, arrived] = await Promise.all([
    prisma.pagePayment.aggregate({ where: { pageId, status: "PAID" }, _count: { _all: true }, _sum: { quantity: true } }),
    prisma.pagePayment.aggregate({ where: { pageId, status: "PAID", checkedInAt: { not: null } }, _count: { _all: true }, _sum: { quantity: true } }),
  ]);
  return {
    title: page.title,
    totalCards: all._count._all,
    totalPeople: all._sum.quantity ?? 0,
    arrivedCards: arrived._count._all,
    arrivedPeople: arrived._sum.quantity ?? 0,
  };
}

/**
 * One scan at the gate of an event. `code` is whatever the scanner read: the
 * card's link or just its token. A valid, paid, unused card of this event is
 * checked in there and then (the whole card: everyone on it comes in together).
 */
export async function gateScan(pageId: number, code: string, staffId: number): Promise<Omit<GateScanResponse, "ok">> {
  const empty = { name: null, pnsId: null, photo: null, items: null, quantity: null, checkedInAt: null, cardEvent: null };
  const token = code.match(/[a-f0-9]{32}/gi)?.pop()?.toLowerCase();
  const payment = token ? await prisma.pagePayment.findUnique({ where: { cardToken: token }, include: { page: { select: { title: true } } } }) : null;
  if (!payment) return { result: "unknown", ...empty, stats: await gateStats(pageId) };
  if (payment.pageId !== pageId) return { result: "other", ...empty, cardEvent: payment.page.title, stats: await gateStats(pageId) };

  const member = await memberOf(payment.memberId);
  const who = { name: payment.name, pnsId: member?.pnsId ?? null, photo: member?.ownerPhoto ?? null, items: itemsText(payment), quantity: payment.quantity, cardEvent: null };
  if (payment.status !== "PAID") return { result: "unpaid", ...who, checkedInAt: null, stats: await gateStats(pageId) };

  const now = new Date();
  // Only the first scan wins, even if two gates read the same card at the same moment.
  const res = await prisma.pagePayment.updateMany({ where: { id: payment.id, checkedInAt: null }, data: { checkedInAt: now, checkedInById: staffId } });
  if (res.count === 1) return { result: "ok", ...who, checkedInAt: now.toISOString(), stats: await gateStats(pageId) };
  const first = await prisma.pagePayment.findUnique({ where: { id: payment.id }, select: { checkedInAt: true } });
  return { result: "used", ...who, checkedInAt: first?.checkedInAt?.toISOString() ?? null, stats: await gateStats(pageId) };
}

/** Events a gate screen can be opened for: pages that hand out a card, newest event first. */
export async function listGatePages(): Promise<GatePageDto[]> {
  const pages = await prisma.paymentPage.findMany({ where: { cardTemplateId: { not: null } }, orderBy: [{ eventDate: "desc" }, { createdAt: "desc" }], take: 100 });
  return Promise.all(
    pages.map(async p => {
      const s = await gateStats(p.id);
      return { id: p.id, title: p.title, eventDate: p.eventDate ? p.eventDate.toISOString() : null, venue: p.venue, totalPeople: s.totalPeople, arrivedPeople: s.arrivedPeople };
    })
  );
}
