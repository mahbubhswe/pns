import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CardPage from "@/components/card/CardPage";
import { getCardView } from "@/features/paypage";
import { getPublicSettings } from "@/features/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your card", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** A payer's entry card, found by the secret token in its link / QR code. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [card, settings] = await Promise.all([getCardView(token), getPublicSettings()]);
  if (!card) notFound();
  return <CardPage card={card} siteName={settings.site.name} />;
}
