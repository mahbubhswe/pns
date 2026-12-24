// Ask the payer how they will pay, just before going to the gateway. Each way
// shows the total it costs; the gateway's charge is inside that total.
import Swal from "sweetalert2";
import { apiGet } from "@/lib/api";
import type { PayChoicesResponse } from "@/types/api";

/**
 * Returns the chosen method id (undefined when no methods are set up, so
 * nothing is added), or null when the payer closed the question.
 */
export async function choosePayMethod(amount: number): Promise<{ method?: string } | null> {
  const { choices } = await apiGet<PayChoicesResponse>(`/api/payments/methods?amount=${amount}`);
  if (choices.length === 0) return {};
  const res = await Swal.fire({
    title: "How will you pay?",
    input: "radio",
    inputOptions: Object.fromEntries(choices.map(c => [c.id, `${c.label}: BDT ${c.total.toLocaleString("en-IN")}`])),
    inputValue: choices.length === 1 ? choices[0].id : undefined,
    inputValidator: v => (v ? null : "Choose one to continue."),
    confirmButtonText: "Continue to pay",
    showCancelButton: true,
    // One per line, so each total is easy to read on a phone.
    didOpen: el => el.querySelector<HTMLElement>(".swal2-radio")?.style.setProperty("flex-direction", "column"),
  });
  return res.isConfirmed && res.value ? { method: String(res.value) } : null;
}
