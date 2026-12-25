// Sending through a relay: this same app on a host whose SMTP ports are open.
// The sending site posts the message and the SMTP account over HTTPS; the
// relay hands it to the mail server. Both hold MAIL_RELAY_SECRET.
import { timingSafeEqual } from "crypto";
import type Mail from "nodemailer/lib/mailer";
import { env } from "@/lib/config/env";

export type RelaySmtp = { host: string; port: number; secure: boolean; user: string; pass: string };
export type RelayMail = {
  from: string;
  to: string;
  subject: string;
  html?: string;
  text?: string;
  attachments?: Array<{ filename: string; contentBase64: string; contentType?: string }>;
};
export type RelayAnswer = { ok: boolean; code?: string; responseCode?: number; message?: string };

/** Vercel refuses request bodies over about 4.5 MB. */
const MAX_BODY_BYTES = 4_000_000;

/** The relay to send through, when this site is set up to use one. */
export const relayTarget = () => (env.MAIL_RELAY_URL && env.MAIL_RELAY_SECRET ? { url: env.MAIL_RELAY_URL, secret: env.MAIL_RELAY_SECRET } : null);

/** True when `given` is this relay's secret (and one is set at all). */
export function isRelaySecret(given: string | null): boolean {
  const own = env.MAIL_RELAY_SECRET;
  if (!own || own.length < 32 || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(own);
  return a.length === b.length && timingSafeEqual(a, b);
}

const text = (v: unknown) => (typeof v === "string" ? v : undefined);

/** Hand one message to the relay. Throws an error shaped like nodemailer's (code, responseCode) when it fails. */
export async function sendViaRelay(target: { url: string; secret: string }, smtp: RelaySmtp, mail: Mail.Options): Promise<void> {
  const body: { smtp: RelaySmtp; mail: RelayMail } = {
    smtp,
    mail: {
      from: String(mail.from ?? ""),
      to: String(mail.to ?? ""),
      subject: String(mail.subject ?? ""),
      html: text(mail.html),
      text: text(mail.text),
      attachments: (mail.attachments ?? []).map(a => ({
        filename: String(a.filename ?? "attachment"),
        contentBase64: Buffer.isBuffer(a.content) ? a.content.toString("base64") : Buffer.from(String(a.content ?? "")).toString("base64"),
        contentType: a.contentType,
      })),
    },
  };
  const payload = JSON.stringify(body);
  if (Buffer.byteLength(payload) > MAX_BODY_BYTES) throw Object.assign(new Error("The email and its attachments are too large for the relay (about 3 MB at most)."), { code: "ERELAYSIZE" });
  let res: Response;
  try {
    res = await fetch(target.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mail-Relay-Secret": target.secret },
      body: payload,
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
  } catch (err) {
    throw Object.assign(new Error(`The mail relay could not be reached: ${String(err)}`), { code: "ERELAY" });
  }
  const answer = (await res.json().catch(() => null)) as RelayAnswer | null;
  if (res.ok && answer?.ok) return;
  // A refusal by the relay itself (not by the mail server) has its own codes.
  if (!res.ok) throw Object.assign(new Error(`The mail relay answered ${res.status}`), { code: res.status === 401 ? "ERELAYAUTH" : "ERELAY" });
  throw Object.assign(new Error(answer?.message ?? "The mail server did not take the message."), { code: answer?.code, responseCode: answer?.responseCode });
}
