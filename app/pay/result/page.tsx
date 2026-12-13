import type { Metadata } from "next";
import { PayResultView } from "@/components/paypage/PayPageView";
import { getPaymentReceipt } from "@/features/paypage";
import { getPublicSettings } from "@/features/settings";
import { visibleHomeSections } from "@/lib/shared/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Payment", robots: { index: false } };

type Search = { status?: string; ref?: string; card?: string };

/**
 * Where the gateway sends a payment-page payer back to. The status shown is
 * what our records say (set by the gateway callback), not what the URL claims.
 */
export default async function PayResultPage({ searchParams }: { searchParams: Promise<Search> }) {
  const [settings, sp] = await Promise.all([getPublicSettings(), searchParams]);
  const ref = /^[A-Z0-9-]{1,40}$/i.test(sp.ref ?? "") ? (sp.ref as string).toUpperCase() : "";
  const card = /^[a-f0-9]{32}$/.test(sp.card ?? "") ? (sp.card as string) : null;
  const receipt = ref ? await getPaymentReceipt(ref, card) : null;
  const claimed = sp.status === "cancelled" ? "cancelled" : "failed";
  const status = receipt?.status === "PAID" ? "success" : claimed;
  return (
    <PayResultView
      status={status}
      receipt={receipt ? { ref, title: receipt.title, slug: receipt.slug, thankYou: receipt.thankYou, amount: receipt.amount, cardUrl: receipt.cardUrl } : null}
      site={settings.site}
      sections={visibleHomeSections(settings)}
      registrationOpen={settings.registration.open}
    />
  );
}
