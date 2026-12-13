import { NextResponse, type NextRequest } from "next/server";
import { json, publicOrigin, route } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";
import { sendApplicationEmail } from "@/features/membership";
import { bookMembershipFee, confirmPayment, markPaymentFailed, validateGatewayPayment } from "@/features/payment";
import { confirmPagePayment, isPagePaymentTran, markPagePaymentFailed } from "@/features/paypage";
import { getPublicSettings } from "@/features/settings";

type Params = { result: string };

/** Names the gateway may use for its transaction id (its docs do not fix one). */
const TRANSACTION_KEYS = ["transaction_id", "transactionId", "txn_id", "tran_id", "payment_id"];

/** Everything that came with the request: the query string, then a form or JSON body. */
async function incoming(req: NextRequest): Promise<Map<string, string>> {
  const seen = new Map<string, string>();
  const put = (k: string, v: unknown) => {
    if ((typeof v === "string" || typeof v === "number") && String(v) && !seen.has(k)) seen.set(k, String(v));
  };
  req.nextUrl.searchParams.forEach((v, k) => put(k, v));
  if (req.method === "POST") {
    const type = req.headers.get("content-type") ?? "";
    if (type.includes("json")) {
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      for (const [k, v] of Object.entries(body ?? {})) put(k, v);
      // Notifications may nest the payment under "data".
      const data = body && typeof body.data === "object" && body.data ? (body.data as Record<string, unknown>) : {};
      for (const [k, v] of Object.entries(data)) put(k, v);
    } else {
      const form = await req.formData().catch(() => null);
      form?.forEach((v, k) => put(k, v));
    }
  }
  return seen;
}

/**
 * Moneybag sends the payer's browser back to /success, /fail or /cancel, and
 * notifies /ipn server-to-server. Nothing that arrives here is trusted: the
 * transaction id is checked with Moneybag's verify API, and only that answer
 * (which order, how much) decides whether a payment counts. `o` is our own
 * order id, put on the URLs when the checkout was opened; it only tells
 * membership fees and payment-page payments apart and finds the result page.
 */
const handle = route<Params>(async (req, { params }) => {
  const { result } = params;
  const origin = publicOrigin(req);
  const seen = await incoming(req);
  const ours = seen.get("o") ?? seen.get("order_id") ?? null;
  const transactionId = TRANSACTION_KEYS.map(k => seen.get(k)).find(Boolean) ?? null;
  const withRef = (ref?: string | null) => (ref ? `&ref=${encodeURIComponent(ref)}` : "");
  const toMembership = (status: string, ref?: string | null) => NextResponse.redirect(`${origin}/payment/result?status=${status}${withRef(ref)}`, 303);
  const toPage = (status: string, ref?: string | null) => NextResponse.redirect(`${origin}/pay/result?status=${status}${withRef(ref)}`, 303);
  // Field names only (never values), so the gateway's contract can be read from the logs.
  logger.info("Payment callback", { result, method: req.method, fields: [...seen.keys()].sort().join(",") });

  try {
    if (result === "success" || result === "ipn") {
      const v = await validateGatewayPayment(transactionId);

      // Payment page (event, dues, donation…)
      if (isPagePaymentTran(v?.tranId ?? ours)) {
        const { site } = await getPublicSettings();
        // Not verified: nothing is changed (a later notification may still confirm it).
        const outcome = v ? await confirmPagePayment(v, site.name, origin) : { payment: null, slug: null, paid: false, cardToken: null };
        if (result === "ipn") return json({ ok: true });
        // The card token goes only to the payer's own browser, so only they are offered the download.
        const card = outcome.paid && outcome.cardToken ? `&card=${outcome.cardToken}` : "";
        return NextResponse.redirect(`${origin}/pay/result?status=${outcome.paid ? "success" : "failed"}${withRef(outcome.payment?.ref)}${card}`, 303);
      }

      // Membership fee
      const outcome = await confirmPayment(v);
      // Into the society's books. One voucher per transaction, so the second callback only retries a failure.
      if (outcome.paid && outcome.user) await bookMembershipFee(outcome.user);
      if (outcome.newlyPaid && outcome.user) {
        // The application PDF + email go out once, when the payment is confirmed.
        await sendApplicationEmail(outcome.user).catch(err => logger.error("Application email failed", { error: String(err) }));
      }
      if (result === "ipn") return json({ ok: true });
      return toMembership(outcome.paid ? "success" : "failed", outcome.user?.applicationRef);
    }

    if (result === "fail" || result === "cancel") {
      const status = result === "cancel" ? "cancelled" : "failed";
      if (isPagePaymentTran(ours)) {
        const outcome = await markPagePaymentFailed(ours as string);
        return toPage(outcome.paid ? "success" : status, outcome.payment?.ref);
      }
      const user = await markPaymentFailed(ours);
      return toMembership(status, user?.applicationRef);
    }
  } catch (err) {
    logger.error("Payment callback failed", { result, error: String(err) });
    if (result === "ipn") return json({ ok: false }, 500);
    return isPagePaymentTran(ours) ? toPage("failed") : toMembership("failed");
  }
  return json({ ok: false, error: "Not found" }, 404);
});

// The browser may come back by GET or POST; the notification is a POST.
export const GET = handle;
export const POST = handle;
