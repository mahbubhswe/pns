// Sending through the Gmail API (HTTPS), for hosts that block the SMTP ports.
// An administrator connects a Gmail account once (Google's consent screen);
// the refresh token is stored encrypted and exchanged for short-lived access
// tokens when mail is sent.
import MailComposer from "nodemailer/lib/mail-composer";
import type Mail from "nodemailer/lib/mailer";
import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/server/crypto";

export const GMAIL_SETTING_KEY = "mail_gmail";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
/** Send only (no reading of the mailbox), plus the address of the account that was connected. */
const SCOPES = "https://www.googleapis.com/auth/gmail.send openid email";

export type StoredGmail = {
  clientId: string;
  clientSecretBox: string | null;
  refreshTokenBox: string | null;
  /** The Gmail address that was connected. */
  email: string;
  /** One connection attempt in progress: its random state, where Google sends the browser back, and when it began. */
  pending: { state: string; redirectUri: string; at: number } | null;
};

export type GmailAuth = { clientId: string; clientSecret: string; refreshToken: string; email: string };

/** A failure an administrator can act on; `reconnect` when the permission is gone. */
export class GmailError extends Error {
  constructor(message: string, readonly reconnect = false) {
    super(message);
  }
}

export async function readStoredGmail(): Promise<StoredGmail> {
  const row = await prisma.siteSetting.findUnique({ where: { key: GMAIL_SETTING_KEY } });
  const v = (row?.value ?? {}) as Partial<StoredGmail>;
  const p = v.pending;
  return {
    clientId: typeof v.clientId === "string" ? v.clientId : "",
    clientSecretBox: typeof v.clientSecretBox === "string" ? v.clientSecretBox : null,
    refreshTokenBox: typeof v.refreshTokenBox === "string" ? v.refreshTokenBox : null,
    email: typeof v.email === "string" ? v.email : "",
    pending: p && typeof p.state === "string" && typeof p.redirectUri === "string" && typeof p.at === "number" ? p : null,
  };
}

export async function writeStoredGmail(value: StoredGmail, updatedById: number): Promise<void> {
  await prisma.siteSetting.upsert({
    where: { key: GMAIL_SETTING_KEY },
    create: { key: GMAIL_SETTING_KEY, value, updatedById },
    update: { value, updatedById },
  });
}

/** The connected account, ready to send with; null when Gmail is not connected. */
export async function getGmailAuth(): Promise<GmailAuth | null> {
  const s = await readStoredGmail();
  const clientSecret = s.clientSecretBox ? decryptSecret(s.clientSecretBox) : null;
  const refreshToken = s.refreshTokenBox ? decryptSecret(s.refreshTokenBox) : null;
  return s.clientId && clientSecret && refreshToken ? { clientId: s.clientId, clientSecret, refreshToken, email: s.email } : null;
}

/** Google's consent page. `prompt=consent` makes Google hand out a refresh token every time. */
export function gmailConsentUrl(clientId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: SCOPES, access_type: "offline", prompt: "consent", state });
  return `${AUTH_URL}?${q}`;
}

type TokenAnswer = { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; scope?: string; error?: string; error_description?: string };

async function token(params: Record<string, string>): Promise<TokenAnswer> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  return ((await res.json().catch(() => null)) as TokenAnswer | null) ?? { error: `http_${res.status}` };
}

/** Finish a connection: trade the code Google sent back for a refresh token and the account's address. */
export async function exchangeGmailCode(clientId: string, clientSecret: string, code: string, redirectUri: string): Promise<{ refreshToken: string; email: string }> {
  const t = await token({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" });
  if (t.error === "invalid_client") throw new GmailError("Google did not accept the client ID or client secret.");
  if (!t.refresh_token) throw new GmailError(`Google did not give permission to send${t.error ? ` (${t.error})` : ""}. Try again.`);
  if (!(t.scope ?? "").includes("gmail.send")) throw new GmailError("Permission to send email was not ticked on Google's page. Connect again and allow it.");
  // The id token comes straight from Google over TLS, so its payload is read without checking the signature.
  let email = "";
  try {
    email = String((JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string }).email ?? "");
  } catch {}
  return { refreshToken: t.refresh_token, email };
}

// Access tokens last about an hour; one is kept per refresh token.
let cached: { key: string; token: string; until: number } | null = null;

async function accessToken(auth: GmailAuth): Promise<string> {
  if (cached && cached.key === auth.refreshToken && cached.until > Date.now() + 60_000) return cached.token;
  const t = await token({ client_id: auth.clientId, client_secret: auth.clientSecret, refresh_token: auth.refreshToken, grant_type: "refresh_token" });
  if (!t.access_token) {
    // invalid_grant: the permission was withdrawn or has expired.
    throw new GmailError(`Google refused the saved Gmail permission (${t.error ?? "no token"}).`, t.error === "invalid_grant" || t.error === "invalid_client");
  }
  cached = { key: auth.refreshToken, token: t.access_token, until: Date.now() + (t.expires_in ?? 3000) * 1000 };
  return t.access_token;
}

/** Send one message as the connected account. Gmail always uses that account's address as the sender. */
export async function sendViaGmail(auth: GmailAuth, mail: Mail.Options): Promise<void> {
  const raw = await new MailComposer(mail).compile().build();
  const res = await fetch(SEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(auth)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: raw.toString("base64url") }),
    cache: "no-store",
    signal: AbortSignal.timeout(60_000),
  });
  if (res.ok) return;
  const body = (await res.json().catch(() => null)) as { error?: { message?: string; status?: string } } | null;
  if (res.status === 401) cached = null;
  throw new GmailError(`Gmail refused the message (${res.status}${body?.error?.status ? ` ${body.error.status}` : ""}): ${body?.error?.message ?? "no reason given"}`, res.status === 401 || res.status === 403);
}
