// Payment gateway credentials, entered by an admin and stored in the database.
// Kept out of the public site settings; the password is encrypted at rest and
// never sent back to the browser.
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/server/crypto";
import { ApiError } from "@/lib/server/http/errors";
import type { GatewaySettingsDto } from "@/types/api";
import type { UpdateGatewayInput } from "./schema";

const KEY = "payment_gateway";

type Stored = { enabled: boolean; sandbox: boolean; storeId: string; storePasswordBox: string | null; incomeAccountId: number | null; incomeHeadId: number | null };
export type GatewayConfig = { enabled: boolean; sandbox: boolean; storeId: string; storePassword: string | null; baseUrl: string; incomeAccountId: number | null; incomeHeadId: number | null };

/**
 * Transaction ids are "<prefix><id><mark>…". Payments started in sandbox (test)
 * mode carry X instead of T, so they are never written into the accounts, not
 * even after the gateway is switched to live.
 */
export const tranMark = (gw: { sandbox: boolean }) => (gw.sandbox ? "X" : "T");
export const isTestTran = (tranId: string | null | undefined) => /^[A-Z]+\d+X/.test(tranId ?? "");

async function readStored(): Promise<Stored> {
  const row = await prisma.siteSetting.findUnique({ where: { key: KEY } });
  const v = (row?.value ?? {}) as Partial<Stored>;
  return {
    enabled: v.enabled === true,
    sandbox: v.sandbox !== false,
    storeId: typeof v.storeId === "string" ? v.storeId : "",
    storePasswordBox: typeof v.storePasswordBox === "string" ? v.storePasswordBox : null,
    incomeAccountId: typeof v.incomeAccountId === "number" ? v.incomeAccountId : null,
    incomeHeadId: typeof v.incomeHeadId === "number" ? v.incomeHeadId : null,
  };
}

export async function getGatewayConfig(): Promise<GatewayConfig> {
  const s = await readStored();
  return {
    enabled: s.enabled,
    sandbox: s.sandbox,
    storeId: s.storeId,
    storePassword: s.storePasswordBox ? decryptSecret(s.storePasswordBox) : null,
    baseUrl: s.sandbox ? "https://sandbox.sslcommerz.com" : "https://securepay.sslcommerz.com",
    incomeAccountId: s.incomeAccountId,
    incomeHeadId: s.incomeHeadId,
  };
}

/** Ready to take payments: switched on and fully configured. */
export async function getActiveGateway(): Promise<GatewayConfig | null> {
  const c = await getGatewayConfig();
  return c.enabled && c.storeId && c.storePassword ? c : null;
}

export async function getGatewaySettings(): Promise<GatewaySettingsDto> {
  const s = await readStored();
  const readable = s.storePasswordBox ? decryptSecret(s.storePasswordBox) !== null : false;
  return {
    enabled: s.enabled,
    sandbox: s.sandbox,
    storeId: s.storeId,
    hasPassword: readable,
    passwordUnreadable: Boolean(s.storePasswordBox) && !readable,
    incomeAccountId: s.incomeAccountId,
    incomeHeadId: s.incomeHeadId,
  };
}

export async function updateGatewaySettings(input: UpdateGatewayInput, updatedById: number): Promise<GatewaySettingsDto> {
  const current = await readStored();
  const storePasswordBox = input.storePassword ? encryptSecret(input.storePassword) : current.storePasswordBox;
  if (input.enabled && (!input.storeId || !storePasswordBox)) {
    throw ApiError.badRequest("Enter the Store ID and Store password before switching online payment on.");
  }
  // Test payments are not recorded, so sandbox can be switched on without an account.
  if (input.enabled && !input.sandbox && !input.incomeAccountId) {
    throw ApiError.badRequest("Choose the bank or cash account online payments are recorded into. Every online payment goes into the accounts automatically.");
  }
  if (input.incomeAccountId && !(await prisma.fundAccount.findUnique({ where: { id: input.incomeAccountId }, select: { id: true } }))) {
    throw ApiError.badRequest("The chosen cash/bank account no longer exists.");
  }
  if (input.incomeHeadId) {
    const head = await prisma.ledgerHead.findUnique({ where: { id: input.incomeHeadId }, select: { type: true } });
    if (!head || head.type !== "INCOME") throw ApiError.badRequest("Choose an income head for membership fees.");
  }
  const value: Stored = {
    enabled: input.enabled,
    sandbox: input.sandbox,
    storeId: input.storeId,
    storePasswordBox,
    incomeAccountId: input.incomeAccountId,
    incomeHeadId: input.incomeHeadId,
  };
  await prisma.siteSetting.upsert({
    where: { key: KEY },
    create: { key: KEY, value, updatedById },
    update: { value, updatedById },
  });
  return getGatewaySettings();
}
