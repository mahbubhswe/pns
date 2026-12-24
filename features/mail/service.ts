// Email (SMTP) settings managed from the dashboard, and the "send a test" check.
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/server/crypto";
import { ApiError } from "@/lib/server/http/errors";
import { logger } from "@/lib/server/logger";
import { MAIL_SETTING_KEY, getMailConfig, hasEnvMail, readStoredMail, type StoredMail } from "@/lib/server/mail/config";
import { transportFor } from "@/lib/server/mail/mailer";
import type { MailSettingsDto } from "@/types/api";
import type { UpdateMailInput } from "./schema";

export async function getMailSettings(): Promise<MailSettingsDto> {
  const s = await readStoredMail();
  const readable = s.passwordBox ? decryptSecret(s.passwordBox) !== null : false;
  const active = await getMailConfig();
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
    activeSource: active ? active.source : "none",
    hasServerDefault: hasEnvMail(),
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

/** A short reason an administrator can act on, from an SMTP error. */
function explain(err: unknown): string {
  const e = err as { code?: string; responseCode?: number; message?: string };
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
    await transportFor(config).sendMail({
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
