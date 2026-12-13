// Minimal Moneybag client: open a hosted checkout, verify a payment.
// Docs: https://developers.moneybag.com.bd/docs (API v2, X-Merchant-API-Key).
import { logger } from "@/lib/server/logger";
import { ApiError } from "@/lib/server/http/errors";
import type { GatewayConfig } from "./gateway";

export type CheckoutInput = {
  /** Our own id for the order (10–36 characters); the gateway echoes it back as order_id. */
  tranId: string;
  amount: number;
  productName: string;
  customer: { name: string; email: string; phone: string; address: string };
  urls: { success: string; fail: string; cancel: string; ipn: string };
  /** Application or payment reference, for the gateway's own records. */
  ref: string;
};

/** Smallest amount the gateway takes (BDT). */
export const MIN_GATEWAY_AMOUNT = 10;

type Envelope<T> = { success?: boolean; message?: string | null; data?: T; detail?: unknown };

async function call<T>(gw: GatewayConfig, path: string, init: RequestInit): Promise<{ status: number; body: Envelope<T> | null }> {
  const res = await fetch(`${gw.baseUrl}${path}`, {
    ...init,
    headers: { "X-Merchant-API-Key": gw.apiKey ?? "", "Content-Type": "application/json", Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  const body = (await res.json().catch(() => null)) as Envelope<T> | null;
  return { status: res.status, body };
}

/** Returns the gateway page URL to send the payer to. */
export async function createCheckout(gw: GatewayConfig, input: CheckoutInput): Promise<string> {
  if (input.amount < MIN_GATEWAY_AMOUNT) throw ApiError.badRequest(`Online payments start at BDT ${MIN_GATEWAY_AMOUNT}.`);
  const payload = {
    order_id: input.tranId,
    order_amount: input.amount.toFixed(2),
    currency: "BDT",
    order_description: input.productName.slice(0, 255),
    success_url: input.urls.success,
    fail_url: input.urls.fail,
    cancel_url: input.urls.cancel,
    ipn_url: input.urls.ipn,
    customer: {
      name: input.customer.name.slice(0, 255),
      email: input.customer.email.slice(0, 100),
      phone: input.customer.phone,
      address: (input.customer.address || "Purbachal").slice(0, 200),
      city: "Dhaka",
      country: "Bangladesh",
    },
    metadata: { ref: input.ref },
  };
  let answer: Awaited<ReturnType<typeof call<{ checkout_url?: string; session_id?: string }>>>;
  try {
    answer = await call(gw, "/api/v2/payments/checkout", { method: "POST", body: JSON.stringify(payload) });
  } catch (err) {
    logger.error("Moneybag checkout request failed", { error: String(err) });
    throw ApiError.internal("Could not reach the payment gateway. Please try again in a minute.");
  }
  const url = answer.body?.data?.checkout_url;
  if (answer.status >= 300 || !url) {
    // 401/403 = wrong key (or a live key on sandbox); 422 = a field the gateway did not accept.
    logger.error("Moneybag checkout refused", { status: answer.status, message: answer.body?.message, detail: answer.body?.detail, tranId: input.tranId });
    throw ApiError.internal(
      answer.status === 401 || answer.status === 403
        ? "The payment gateway did not accept our API key. Please contact the committee."
        : "The payment gateway refused the request. Please contact the committee."
    );
  }
  return url;
}

export type ValidatedPayment = { tranId: string; amount: number; currency: string; channel: string; valId: string; riskLevel: string };

/** Statuses that mean "the money was taken". The API documents `verified`; the names are a second check. */
const PAID_STATUSES = new Set(["SUCCESS", "SUCCESSFUL", "SUCCEEDED", "PAID", "COMPLETED", "COMPLETE", "CAPTURED", "VERIFIED", "APPROVED"]);

type Verification = { transaction_id?: string; order_id?: string; status?: string; verified?: boolean; amount?: string | number; currency?: string; payment_method?: string };

/**
 * Ask the gateway whether `transactionId` is a real, completed payment. Never
 * trust what the browser brings back to our success URL; only this answer
 * counts. Returns our own order id and the amount actually paid.
 */
export async function validatePayment(gw: GatewayConfig, transactionId: string): Promise<ValidatedPayment | null> {
  try {
    const { status, body } = await call<Verification>(gw, `/api/v2/payments/verify/${encodeURIComponent(transactionId)}`, { method: "GET" });
    const d = body?.data;
    const state = String(d?.status ?? "").toUpperCase();
    if (status >= 300 || !d || d.verified !== true || !PAID_STATUSES.has(state)) {
      logger.warn("Moneybag verification: not paid", { httpStatus: status, status: d?.status, verified: d?.verified, transactionId });
      return null;
    }
    return {
      tranId: String(d.order_id ?? ""),
      amount: Number(d.amount ?? 0),
      currency: String(d.currency ?? ""),
      channel: String(d.payment_method ?? ""),
      valId: String(d.transaction_id ?? transactionId),
      riskLevel: "0",
    };
  } catch (err) {
    logger.error("Moneybag verification failed", { error: String(err), transactionId });
    return null;
  }
}
