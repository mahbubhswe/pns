import { json, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { checkIn, getCheckin, undoCheckIn } from "@/features/paypage";
import type { CheckinResponse } from "@/types/api";

type Params = { token: string };
const PERM = ["paypages.checkin", "paypages.manage"] as const;

/** Staff at the gate: who a scanned card belongs to and whether it was used. */
export const GET = route<Params>(async (req, { params }) => {
  await requirePermission(req, [...PERM]);
  const body: CheckinResponse = { ok: true, checkin: await getCheckin(params.token), already: false };
  return json(body);
});

/** Check the card in. Scanning it again changes nothing and says so. */
export const POST = route<Params>(async (req, { params }) => {
  const staff = await requirePermission(req, [...PERM]);
  const body: CheckinResponse = { ok: true, ...(await checkIn(params.token, staff.id)) };
  return json(body);
});

/** Undo a check-in made by mistake. */
export const DELETE = route<Params>(async (req, { params }) => {
  await requirePermission(req, [...PERM]);
  const body: CheckinResponse = { ok: true, checkin: await undoCheckIn(params.token), already: false };
  return json(body);
});
