import { json, parseBody, parseIdParam, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { gateScan, gateScanSchema, gateStats } from "@/features/paypage";
import type { GateScanResponse, GateStatsResponse } from "@/types/api";

type Params = { id: string };
const PERM = ["paypages.checkin", "paypages.manage"] as const;

/** The gate screen's counter: how many people of this event have come in. */
export const GET = route<Params>(async (req, { params }) => {
  await requirePermission(req, [...PERM]);
  const body: GateStatsResponse = { stats: await gateStats(parseIdParam(params.id)) };
  return json(body);
});

/** A card was scanned at this event's gate: check it and, if it is good, let it in. */
export const POST = route<Params>(async (req, { params }) => {
  const staff = await requirePermission(req, [...PERM]);
  const { code } = parseBody(gateScanSchema, await readBody(req));
  const body: GateScanResponse = { ok: true, ...(await gateScan(parseIdParam(params.id), code, staff.id)) };
  return json(body);
});
