// Where outgoing email is sent through. Settings saved from the dashboard
// (Site settings → Email) win; without them the SMTP_* environment variables
// are used. The password is stored encrypted (see lib/server/crypto).
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/config/env";
import { decryptSecret } from "@/lib/server/crypto";

export const MAIL_SETTING_KEY = "mail_smtp";
/** Used when no server is given: an email address and an app password are enough for Gmail. */
export const DEFAULT_MAIL_HOST = "smtp.gmail.com";

export type StoredMail = {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  passwordBox: string | null;
  fromName: string;
  fromEmail: string;
};

export type MailConfig = {
  source: "dashboard" | "environment";
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  /** Ready for the "from" header, e.g. `PNS <office@example.com>`. */
  from: string;
};

export async function readStoredMail(): Promise<StoredMail> {
  const row = await prisma.siteSetting.findUnique({ where: { key: MAIL_SETTING_KEY } });
  const v = (row?.value ?? {}) as Partial<StoredMail>;
  return {
    enabled: v.enabled === true,
    host: typeof v.host === "string" ? v.host : "",
    port: typeof v.port === "number" ? v.port : 587,
    secure: v.secure === true,
    user: typeof v.user === "string" ? v.user : "",
    passwordBox: typeof v.passwordBox === "string" ? v.passwordBox : null,
    fromName: typeof v.fromName === "string" ? v.fromName : "",
    fromEmail: typeof v.fromEmail === "string" ? v.fromEmail : "",
  };
}

function envConfig(): MailConfig | null {
  if (!env.SMTP_USER || !env.SMTP_PASS) return null;
  return {
    source: "environment",
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.SMTP_FROM || env.SMTP_USER,
  };
}

/** True when the server has SMTP_* variables to fall back on. */
export const hasEnvMail = () => envConfig() !== null;

/** The settings mail is sent with right now, or null when email is not set up. */
export async function getMailConfig(): Promise<MailConfig | null> {
  const s = await readStoredMail();
  const pass = s.passwordBox ? decryptSecret(s.passwordBox) : null;
  if (s.enabled && s.user && pass) {
    const address = s.fromEmail || s.user;
    return {
      source: "dashboard",
      host: s.host || DEFAULT_MAIL_HOST,
      port: s.port,
      secure: s.secure,
      user: s.user,
      pass,
      from: s.fromName ? `"${s.fromName.replace(/["\\]/g, "")}" <${address}>` : address,
    };
  }
  return envConfig();
}
