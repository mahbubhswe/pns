import { NextResponse } from "next/server";
import { json, publicOrigin, route } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";
import { sendApplicationEmail } from "@/features/membership";
import { bookMembershipFee, confirmPayment, markPaymentFailed, validateGatewayPayment } from "@/features/payment";
import { confirmPagePayment, isPagePaymentTran, markPagePaymentFailed } from "@/features/paypage";
import { getPublicSettings } from "@/features/settings";

type Params = { result: string };

/**
 * SSLCommerz posts here (form-encoded): /success, /fail and /cancel in the
 * payer's browser, /ipn server-to-server. Only the gateway's validation API
 * decides whether a payment counts. The transaction id tells membership fees
 * and payment-page payments apart; browsers are sent on to the matching
 * result page.
 */
export const POST = route<Params>(async (req, { params }) => {
  const { result } = params;
  const form = await req.formData().catch(() => null);
  const get = (k: string) => {
    const v = form?.get(k);
    return typeof v === "string" && v ? v : null;
  };
  const origin = publicOrigin(req);
  const withRef = (ref?: string | null) => (ref ? `&ref=${encodeURIComponent(ref)}` : "");
  const toMembership = (status: string, ref?: string | null) => NextResponse.redirect(`${origin}/payment/result?status=${status}${withRef(ref)}`, 303);
  const toPage = (status: string, ref?: string | null) => NextResponse.redirect(`${origin}/pay/result?status=${status}${withRef(ref)}`, 303);
  const postedTran = get("tran_id");

  try {
    if (result === "success" || result === "ipn") {
      const v = await validateGatewayPayment(get("val_id"));

      // Payment page (event, dues, donation…)
      if (isPagePaymentTran(v?.tranId ?? postedTran)) {
        const { site } = await getPublicSettings();
        const outcome = v ? await confirmPagePayment(v, site.name, origin) : { payment: null, slug: null, paid: false, cardToken: null };
        if (result === "ipn") return json({ ok: true });
        // The card token goes only to the payer's own browser, so only they are offered the download.
        const card = outcome.paid && outcome.cardToken ? `&card=${outcome.cardToken}` : "";
        return NextResponse.redirect(`${origin}/pay/result?status=${outcome.paid ? "success" : "failed"}${withRef(outcome.payment?.ref ?? get("value_a"))}${card}`, 303);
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
      return toMembership(outcome.paid ? "success" : "failed", outcome.user?.applicationRef ?? get("value_a"));
    }

    if (result === "fail" || result === "cancel") {
      const status = result === "cancel" ? "cancelled" : "failed";
      if (isPagePaymentTran(postedTran)) {
        const outcome = await markPagePaymentFailed(postedTran as string);
        return toPage(outcome.paid ? "success" : status, outcome.payment?.ref ?? get("value_a"));
      }
      const user = await markPaymentFailed(postedTran);
      return toMembership(status, user?.applicationRef ?? get("value_a"));
    }
  } catch (err) {
    logger.error("Payment callback failed", { result, error: String(err) });
    if (result === "ipn") return json({ ok: false }, 500);
    return isPagePaymentTran(postedTran) ? toPage("failed", get("value_a")) : toMembership("failed", get("value_a"));
  }
  return json({ ok: false, error: "Not found" }, 404);
});
