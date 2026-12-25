import { json, parseBody, readBody, route } from "@/lib/server/http";
import { assertRelayCaller, relayMail, relayMailSchema } from "@/features/mail";

// SMTP needs the Node runtime, and a slow mail server needs more than the default time.
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Machine to machine: a PNS site on a host that blocks the SMTP ports posts an
 * email here and this one passes it to the mail server. Only a caller holding
 * MAIL_RELAY_SECRET is answered; without that variable the relay is off.
 */
export const POST = route(async req => {
  assertRelayCaller(req.headers.get("x-mail-relay-secret"));
  const input = parseBody(relayMailSchema, await readBody(req));
  return json(await relayMail(input));
});
