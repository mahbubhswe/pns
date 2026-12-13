import { notFound } from "next/navigation";
import GateKiosk from "@/components/gate/GateKiosk";
import { gateStats } from "@/features/paypage";

/** The unattended gate screen of one event. */
export default async function GatePage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const stats = await gateStats(id).catch(() => null);
  if (!stats) notFound();
  return <GateKiosk pageId={id} initial={stats} />;
}
