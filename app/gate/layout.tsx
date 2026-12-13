import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AdminSeed from "@/components/dashboard/AdminSeed";
import { getAdminMe } from "@/features/access";
import { getAdminFromCookies } from "@/lib/server/auth";
import { hasPermission } from "@/lib/shared/permissions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Gate", robots: { index: false, follow: false } };

/**
 * The gate screens run on a tablet left at an entrance. The device is signed
 * in once as a staff user who may check people in; no one else can open them.
 */
export default async function GateLayout({ children }: { children: ReactNode }) {
  const claims = getAdminFromCookies(await cookies());
  const admin = claims ? await getAdminMe(claims) : null;
  if (!admin) redirect("/admin/login");
  if (!hasPermission(admin.permissions, ["paypages.checkin", "paypages.manage"])) redirect("/dashboard");
  return <AdminSeed admin={admin}>{children}</AdminSeed>;
}
