import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import PayPageView from "@/components/paypage/PayPageView";
import { getPayer, getPublicPayPage } from "@/features/paypage";
import { getPublicSettings } from "@/features/settings";
import { getMemberFromCookies } from "@/lib/server/auth";
import { ApiError } from "@/lib/server/http/errors";
import { visibleHomeSections } from "@/lib/shared/settings";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

async function load(slug: string) {
  try {
    return await getPublicPayPage(slug);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await load((await params).slug);
  return { title: page?.title ?? "Payment" };
}

/** A payment page built in the dashboard (Website → Payment pages). */
export default async function PayPage({ params }: Props) {
  const [{ slug }, settings, store] = await Promise.all([params, getPublicSettings(), cookies()]);
  const page = await load(slug);
  if (!page) notFound();
  const member = getMemberFromCookies(store);
  const payer = member ? await getPayer(member.sub) : null;
  return (
    <PayPageView
      page={page}
      payer={payer}
      site={settings.site}
      sections={visibleHomeSections(settings)}
      registrationOpen={settings.registration.open}
    />
  );
}
