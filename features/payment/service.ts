// Online membership payment: start a checkout for an application, and record
// the result the gateway sends back (success / fail / cancel / IPN).
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import type { User } from "@/lib/generated/prisma";
import { ApiError } from "@/lib/server/http/errors";
import { logger } from "@/lib/server/logger";
import { chargeFor, getActiveGateway, getGatewayConfig, isTestTran, tranMark } from "./gateway";
import { recordOnlineIncome } from "@/features/accounting/service";
import { createCheckout, validatePayment, type ValidatedPayment } from "./moneybag";
import type { StartPaymentInput } from "./schema";

const lastTenDigits = (v: string) => v.replace(/\D/g, "").slice(-10);

/** Unique per attempt, ≤ 30 characters as the gateway requires. */
function newTranId(userId: number, mark: string): string {
  return `PNS${userId}${mark}${Date.now().toString(36)}${randomBytes(3).toString("hex")}`.toUpperCase();
}

/** Create a checkout session for an unpaid application; returns the gateway URL. */
export async function startPayment(user: User, origin: string, siteName: string, methodId?: string | null): Promise<string> {
  if (user.paymentStatus === "PAID") throw ApiError.badRequest("This application is already paid.");
  const gw = await getActiveGateway();
  if (!gw) throw ApiError.badRequest("Online payment is not available right now. Please try again later.");

  // The gateway's charge for the chosen way of paying goes on top; the fee itself is what the society receives.
  const { charge } = chargeFor(gw, user.membershipFee, methodId);
  const tranId = newTranId(user.id, tranMark(gw));
  await prisma.user.update({ where: { id: user.id }, data: { paymentTranId: tranId, paymentMethod: "ONLINE", paymentCharge: charge } });

  const cb = `${origin}/api/payments/moneybag`;
  const o = `?o=${encodeURIComponent(tranId)}`;
  return createCheckout(gw, {
    tranId,
    amount: user.membershipFee + charge,
    productName: `${siteName} membership (${user.membershipType === "ASSOCIATE" ? "Associate" : "General"})`,
    customer: { name: user.ownerNameEnglish, email: user.email, phone: user.contactNumber, address: user.presentAddress },
    urls: { success: `${cb}/success${o}`, fail: `${cb}/fail${o}`, cancel: `${cb}/cancel${o}`, ipn: `${cb}/ipn${o}` },
    ref: user.applicationRef ?? "",
  });
}

/** "Pay now" from the tracker: reference + phone must match, like the tracker itself. */
export async function findUnpaidApplication(input: StartPaymentInput): Promise<User> {
  const user = await prisma.user.findUnique({ where: { applicationRef: input.ref } });
  if (!user || lastTenDigits(user.contactNumber) !== lastTenDigits(input.phone)) {
    throw ApiError.notFound("No application matches this reference and phone number.");
  }
  if (user.paymentStatus === "PAID") throw ApiError.badRequest("This application is already paid.");
  return user;
}

export type PaymentOutcome = { user: User | null; paid: boolean; newlyPaid: boolean };

/**
 * Ask the gateway about a transaction id that came back to us. The answer
 * (never what the browser brought) says which order was paid and how much;
 * callers then record it as a membership fee or a payment-page payment.
 */
export async function validateGatewayPayment(valId: string | null): Promise<ValidatedPayment | null> {
  const gw = await getActiveGateway();
  if (!gw || !valId) return null;
  return validatePayment(gw, valId);
}

/**
 * Confirm a payment from the gateway's callback. Only the gateway's own
 * validation answer is trusted; it must match our transaction id and the fee.
 * Safe to call more than once (success redirect and IPN both arrive).
 */
export async function confirmPayment(v: ValidatedPayment | null): Promise<PaymentOutcome> {
  if (!v) return { user: null, paid: false, newlyPaid: false };

  const user = await prisma.user.findUnique({ where: { paymentTranId: v.tranId } });
  if (!user) {
    logger.warn("Payment for an unknown transaction", { tranId: v.tranId });
    return { user: null, paid: false, newlyPaid: false };
  }
  if (user.paymentStatus === "PAID") return { user, paid: true, newlyPaid: false };
  if (v.currency !== "BDT" || v.amount + 0.001 < user.membershipFee + user.paymentCharge) {
    logger.warn("Payment amount mismatch", { userId: user.id, amount: v.amount, expected: user.membershipFee + user.paymentCharge, currency: v.currency });
    return { user, paid: false, newlyPaid: false };
  }
  if (v.riskLevel === "1") logger.warn("Gateway flagged this payment as risky; check it before approving", { userId: user.id, tranId: v.tranId });

  // Conditional update: only one of the success redirect / IPN wins.
  const res = await prisma.user.updateMany({
    where: { id: user.id, paymentStatus: { not: "PAID" } },
    data: { paymentStatus: "PAID", paymentValId: v.valId, paymentChannel: v.channel || null, paidAt: new Date() },
  });
  const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  return { user: updated, paid: true, newlyPaid: res.count === 1 };
}

/** Failed or cancelled at the gateway: the applicant can try again from the tracker. */
export async function markPaymentFailed(tranId: string | null): Promise<User | null> {
  if (!tranId) return null;
  const user = await prisma.user.findUnique({ where: { paymentTranId: tranId } });
  if (!user) return null;
  if (user.paymentStatus !== "PAID") {
    return prisma.user.update({ where: { id: user.id }, data: { paymentStatus: "FAILED" } });
  }
  return user;
}

/** For a voucher: the books hold the price; the gateway charge was paid on top by the payer. */
export const chargeNote = (charge: number) => (charge > 0 ? ` Gateway charge BDT ${charge} paid by the payer on top.` : "");

/** Record every online membership fee that is paid but not in the books yet. */
export async function bookUnrecordedMembershipFees(): Promise<number> {
  const paid = await prisma.user.findMany({ where: { paymentStatus: "PAID", paymentMethod: "ONLINE", paymentTranId: { not: null } }, take: 5000 });
  if (paid.length === 0) return 0;
  const booked = await prisma.voucher.findMany({
    where: { type: "INCOME", status: { not: "VOID" }, OR: [{ reference: { in: paid.map(u => u.paymentTranId as string) } }, { memberId: { in: paid.map(u => u.id) } }] },
    select: { reference: true, memberId: true },
  });
  const refs = new Set(booked.map(v => v.reference));
  const members = new Set(booked.map(v => v.memberId));
  let n = 0;
  for (const u of paid) if (!refs.has(u.paymentTranId) && !members.has(u.id) && (await bookMembershipFee(u))) n++;
  return n;
}

/**
 * Put a confirmed online membership fee into the society's books (an income
 * voucher), when an account for online payments is set in Site settings.
 * Never throws: a bookkeeping problem must not undo a real payment.
 */
export async function bookMembershipFee(user: User): Promise<string | null> {
  try {
    const gw = await getGatewayConfig();
    if (!gw.incomeAccountId || !user.paymentTranId || isTestTran(user.paymentTranId)) return null;
    return await recordOnlineIncome({
      accountId: gw.incomeAccountId,
      headId: gw.incomeHeadId,
      amount: user.membershipFee,
      partyName: user.ownerNameEnglish,
      reference: user.paymentTranId,
      description: `Membership fee, paid online${user.paymentChannel ? ` (${user.paymentChannel})` : ""}. ${user.applicationRef ?? ""}${chargeNote(user.paymentCharge)}`.trim(),
      memberId: user.id,
    });
  } catch (err) {
    logger.error("Could not record the membership fee in the books", { userId: user.id, error: String(err) });
    return null;
  }
}
