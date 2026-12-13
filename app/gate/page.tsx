import GatePicker from "@/components/gate/GatePicker";
import { listGatePages } from "@/features/paypage";

/** Choose which event this device is the gate for. */
export default async function GateIndexPage() {
  return <GatePicker pages={await listGatePages()} />;
}
