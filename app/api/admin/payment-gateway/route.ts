import { json, parseBody, readBody, route } from "@/lib/server/http";
import { requirePermission } from "@/features/access";
import { bookUnrecordedMembershipFees, getGatewaySettings, updateGatewaySchema, updateGatewaySettings } from "@/features/payment";
import { bookUnrecordedPagePayments } from "@/features/paypage";
import type { GatewaySettingsResponse } from "@/types/api";

/** Online payment (SSLCommerz) credentials. The password is write-only. */
export const GET = route(async req => {
  await requirePermission(req, "settings.manage");
  const body: GatewaySettingsResponse = { gateway: await getGatewaySettings() };
  return json(body);
});

export const PUT = route(async req => {
  const actor = await requirePermission(req, "settings.manage");
  const input = parseBody(updateGatewaySchema, await readBody(req));
  const gateway = await updateGatewaySettings(input, actor.id);
  // Anything paid online before an account was chosen is put into the books now.
  const caughtUp = gateway.incomeAccountId ? (await bookUnrecordedMembershipFees()) + (await bookUnrecordedPagePayments()) : 0;
  const body: GatewaySettingsResponse = { gateway, caughtUp };
  return json(body);
});
