// Email (SMTP) settings managed from the dashboard, and the "send a test" check.
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/server/crypto";
import { ApiError } from "@/lib/server/http/errors";
import { logger } from "@/lib/server/logger";
import { MAIL_SETTING_KEY, getMailConfig, hasEnvMail, readStoredMail, type StoredMail } from "@/lib/server/mail/config";
import { deliver, transportFor } from "@/lib/server/mail/mailer";
import { isRelaySecret, type RelayAnswer } from "@/lib/server/mail/relay";
import { randomBytes } from "crypto";
import { GmailError, exchangeGmailCode, gmailConsentUrl, readStoredGmail, writeStoredGmail } from "@/lib/server/mail/gmail";
import type { MailSettingsDto } from "@/types/api";
import type { ConnectGmailInput, RelayMailInput, UpdateMailInput } from "./schema";

export async function getMailSettings(): Promise<MailSettingsDto> {
  const s = await readStoredMail();
  const readable = s.passwordBox ? decryptSecret(s.passwordBox) !== null : false;
  const active = await getMailConfig();
  const g = await readStoredGmail();
  return {
    enabled: s.enabled,
    host: s.host,
    port: s.port,
    secure: s.secure,
    user: s.user,
    fromName: s.fromName,
    fromEmail: s.fromEmail,
    hasPassword: readable,
    passwordUnreadable: Boolean(s.passwordBox) && !readable,
    activeSource: active ? (active.gmail ? "gmail" : active.source) : "none",
    hasServerDefault: hasEnvMail(),
    gmail: {
      clientId: g.clientId,
      hasSecret: Boolean(g.clientSecretBox && decryptSecret(g.clientSecretBox) !== null),
      connected: Boolean(active?.gmail),
      email: active?.gmail ? g.email : "",
    },
  };
}

export async function updateMailSettings(input: UpdateMailInput, updatedById: number): Promise<MailSettingsDto> {
  const current = await readStoredMail();
  const passwordBox = input.password ? encryptSecret(input.password) : current.passwordBox;
  if (input.enabled && (!input.user || !passwordBox)) {
    throw ApiError.badRequest("Enter the login and its password or key first.");
  }
  const value: StoredMail = {
    enabled: input.enabled,
    host: input.host,
    port: input.port,
    secure: input.secure,
    user: input.user,
    passwordBox,
    fromName: input.fromName,
    fromEmail: input.fromEmail,
  };
  await prisma.siteSetting.upsert({
    where: { key: MAIL_SETTING_KEY },
    create: { key: MAIL_SETTING_KEY, value, updatedById },
    update: { value, updatedById },
  });
  return getMailSettings();
}

// ---------------------------------------------------------------------------
// Gmail (through Google's API, for hosts that block the SMTP ports)

export const GMAIL_CALLBACK_PATH = "/api/admin/mail/gmail/callback";
/** How long Google's consent page may stay open before the attempt is void. */
const CONNECT_WINDOW_MS = 10 * 60_000;
const bareHost = (origin: string) => new URL(origin).host.replace(/^www\./, "");

/**
 * Save the OAuth client and answer with Google's consent page to send the
 * administrator to. `origin` is where their dashboard is open (with or without
 * www); it must be this site.
 */
export async function startGmailConnect(input: ConnectGmailInput, siteOrigin: string, updatedById: number): Promise<string> {
  if (bareHost(input.origin) !== bareHost(siteOrigin)) throw ApiError.badRequest("Open the dashboard on the website's own address and try again.");
  const current = await readStoredGmail();
  const clientSecretBox = input.clientSecret ? encryptSecret(input.clientSecret) : current.clientSecretBox;
  if (!clientSecretBox) throw ApiError.badRequest("Enter the client secret from Google Cloud.");
  const state = randomBytes(24).toString("hex");
  const redirectUri = `${new URL(input.origin).origin}${GMAIL_CALLBACK_PATH}`;
  // A changed client cannot use the old permission, so it is dropped.
  const sameClient = input.clientId === current.clientId && !input.clientSecret;
  await writeStoredGmail(
    { clientId: input.clientId, clientSecretBox, refreshTokenBox: sameClient ? current.refreshTokenBox : null, email: sameClient ? current.email : "", pending: { state, redirectUri, at: Date.now() } },
    updatedById
  );
  return gmailConsentUrl(input.clientId, redirectUri, state);
}

export type GmailConnectResult = { ok: boolean; why: "connected" | "state" | "denied" | "client" | "other"; returnTo: string | null };

/** Google sent the browser back: check it is the attempt we started, then keep the permission. */
export async function finishGmailConnect(q: { code: string | null; state: string | null; error: string | null }, updatedById: number): Promise<GmailConnectResult> {
  const s = await readStoredGmail();
  const returnTo = s.pending ? new URL(s.pending.redirectUri).origin : null;
  if (!s.pending || !q.state || q.state !== s.pending.state || Date.now() - s.pending.at > CONNECT_WINDOW_MS) return { ok: false, why: "state", returnTo };
  const secret = s.clientSecretBox ? decryptSecret(s.clientSecretBox) : null;
  if (q.error || !q.code || !secret) {
    await writeStoredGmail({ ...s, pending: null }, updatedById);
    return { ok: false, why: q.error ? "denied" : "other", returnTo };
  }
  try {
    const { refreshToken, email } = await exchangeGmailCode(s.clientId, secret, q.code, s.pending.redirectUri);
    await writeStoredGmail({ ...s, refreshTokenBox: encryptSecret(refreshToken), email, pending: null }, updatedById);
    return { ok: true, why: "connected", returnTo };
  } catch (err) {
    logger.error("Gmail connection failed", { error: String(err) });
    await writeStoredGmail({ ...s, pending: null }, updatedById);
    return { ok: false, why: err instanceof GmailError && /client/.test(err.message) ? "client" : "other", returnTo };
  }
}

/** Forget the Gmail permission (the OAuth client stays, to connect again). Mail goes back to the SMTP settings. */
export async function disconnectGmail(updatedById: number): Promise<MailSettingsDto> {
  const s = await readStoredGmail();
  await writeStoredGmail({ ...s, refreshTokenBox: null, email: "", pending: null }, updatedById);
  return getMailSettings();
}

// ---------------------------------------------------------------------------
// Relay (this app on a host whose SMTP ports are open, sending for one that is blocked)

/** Only a site that holds this relay's secret may use it. */
export function assertRelayCaller(secret: string | null): void {
  if (!isRelaySecret(secret)) throw ApiError.unauthorized("Not allowed.");
}

/** Pass one message on to the mail server. The failure goes back as nodemailer reported it, never as a thrown error. */
export async function relayMail(input: RelayMailInput): Promise<RelayAnswer> {
  try {
    await transportFor({ source: "dashboard", ...input.smtp, from: input.mail.from }).sendMail({
      from: input.mail.from,
      to: input.mail.to,
      subject: input.mail.subject,
      html: input.mail.html,
      text: input.mail.text,
      attachments: input.mail.attachments.map(a => ({ filename: a.filename, content: Buffer.from(a.contentBase64, "base64"), contentType: a.contentType })),
    });
    return { ok: true };
  } catch (err) {
    const e = err as { code?: string; responseCode?: number; message?: string };
    logger.error("Relayed email failed", { code: e.code, responseCode: e.responseCode });
    return { ok: false, code: e.code, responseCode: e.responseCode, message: "The mail server did not take the message." };
  }
}

/** A short reason an administrator can act on, from an SMTP error. */
function explain(err: unknown): string {
  if (err instanceof GmailError) return err.reconnect ? "Gmail no longer accepts the saved permission. Connect Gmail again." : err.message;
  const e = err as { code?: string; responseCode?: number; message?: string };
  if (e.code === "ERELAYSIZE") return e.message ?? "The email is too large.";
  if (e.code === "ERELAYAUTH") return "The mail relay did not accept this site. Check MAIL_RELAY_SECRET on both sides.";
  if (e.code === "ERELAY") return "The mail relay could not be reached. Check that the relay site is up.";
  if (e.code === "EAUTH" || e.responseCode === 535) return "The mail server rejected the username or password. For Gmail, use an app password, not your normal password.";
  if (e.code === "ENOTFOUND" || e.code === "EDNS") return "The server name could not be found. Check the SMTP server.";
  if (e.code === "ETIMEDOUT" || e.code === "ECONNECTION" || e.code === "ECONNREFUSED" || e.code === "ESOCKET") {
    return "Could not connect to the mail server. Check the server and the port. Many hosting companies block ports 25, 465 and 587: use port 2525 if your email service offers it.";
  }
  return `The mail server refused the message${e.responseCode ? ` (${e.responseCode})` : ""}.`;
}

/** Send a test message with the settings in use now, and say plainly why it failed. */
export async function sendTestMail(to: string, siteName: string): Promise<{ source: "dashboard" | "environment" }> {
  const config = await getMailConfig();
  if (!config) throw ApiError.badRequest("Email is not set up yet. Save the settings and switch them on first.");
  try {
    await deliver(config, {
      from: config.from,
      to,
      subject: `Test email — ${siteName}`,
      text: `This is a test email from the ${siteName} website. If you can read it, email is working.`,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#12241D"><p>This is a test email from the <b>${siteName.replace(/[<>&]/g, "")}</b> website.</p><p>If you can read it, email is working.</p></div>`,
    });
  } catch (err) {
    logger.error("Test email failed", { error: String(err) });
    throw ApiError.badRequest(explain(err));
  }
  return { source: config.source };
}
