import type { Metadata } from "next";
import LoginForm from "@/components/LoginForm";
import { getPublicSettings } from "@/features/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Member Login" };

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function LoginPage({ searchParams }: Props) {
  const [{ site }, { next }] = await Promise.all([getPublicSettings(), searchParams]);
  // Sent here from a payment page: the form explains why and returns there.
  const toPayment = typeof next === "string" && next.startsWith("/pay/");
  return <LoginForm site={site} toPayment={toPayment} />;
}
