import nodemailer, { type Transporter } from "nodemailer";
import { logger } from "@/lib/server/logger";
import { getMailConfig, type MailConfig } from "./config";

export type MailAttachment = {
  filename: string;
  content: Buffer;
  contentType?: string;
};

export type MailMessage = {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: MailAttachment[];
};

// One transporter per distinct configuration, so a change saved in the
// dashboard takes effect on the next email.
let cached: { key: string; transport: Transporter } | null = null;

export function transportFor(c: MailConfig): Transporter {
  const key = [c.host, c.port, c.secure, c.user, c.pass].join("|");
  if (cached?.key === key) return cached.transport;
  const transport = nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.secure,
    auth: { user: c.user, pass: c.pass },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
  });
  cached = { key, transport };
  return transport;
}

/** True when email can be sent (dashboard settings or SMTP_* variables). */
export async function isMailConfigured(): Promise<boolean> {
  return (await getMailConfig()) !== null;
}

/**
 * Send an email. When email is not set up this logs a warning and resolves
 * `{ sent: false }` so that business flows (e.g. registration) still succeed.
 */
export async function sendMail(message: MailMessage): Promise<{ sent: boolean }> {
  const config = await getMailConfig();
  if (!config) {
    logger.warn("Mailer disabled: email is not set up", { to: message.to, subject: message.subject });
    return { sent: false };
  }

  await transportFor(config).sendMail({
    from: config.from,
    to: message.to,
    subject: message.subject,
    html: message.html,
    text: message.text,
    attachments: message.attachments,
  });
  return { sent: true };
}
