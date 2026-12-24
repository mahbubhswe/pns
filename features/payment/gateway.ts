// Payment gateway (Moneybag) credentials, entered by an admin and stored in the database.
// Kept out of the public site settings; the API key is encrypted at rest and
// never sent back to the browser.
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/server/crypto";
import { ApiError } from "@/lib/server/http/errors";
import type { GatewaySettingsDto } from "@/types/api";
import { totalWithCharge, type PayMethod } from "@/lib/shared/charge";
import type { UpdateGatewayInput } from "./schema";

const KEY = "payment_gateway";

/** Moneybag API addresses. The live one can be changed in the dashboard if Moneybag gives another. */
export const MONEYBAG_SANDBOX_URL = "https://sandbox.api.moneybag.com.bd";
export const MONEYBAG_LIVE_URL = "https://api.moneybag.com.bd";

type Stored = { enabled: boolean; sandbox: boolean; apiKeyBox: string | null; liveUrl: string; incomeAccountId: number | null; incomeHeadId: number | null; methods: PayMethod[] };
export type GatewayConfig = { enabled: boolean; sandbox: boolean; apiKey: string | null; baseUrl: string; incomeAccountId: number | null; incomeHeadId: number | null; methods: PayMethod[] };

/** Ways of paying with the gateway's percentage for each, as saved (anything malformed is dropped). */
function methodsOf(v: unknown): PayMethod[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap(m => {
    const x = m as Partial<PayMethod> | null;
    return x && typeof x.id === "string" && typeof x.label === "string" && typeof x.rate === "number" ? [{ id: x.id, label: x.label, rate: x.rate }] : [];
  });
}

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
    // Credentials saved for the previous gateway (SSLCommerz) are ignored: a Moneybag key must be entered.
    apiKeyBox: typeof v.apiKeyBox === "string" ? v.apiKeyBox : null,
    liveUrl: typeof v.liveUrl === "string" && v.liveUrl ? v.liveUrl : MONEYBAG_LIVE_URL,
    incomeAccountId: typeof v.incomeAccountId === "number" ? v.incomeAccountId : null,
    incomeHeadId: typeof v.incomeHeadId === "number" ? v.incomeHeadId : null,
    methods: methodsOf(v.methods),
  };
}

export async function getGatewayConfig(): Promise<GatewayConfig> {
  const s = await readStored();
  return {
    enabled: s.enabled,
    sandbox: s.sandbox,
    apiKey: s.apiKeyBox ? decryptSecret(s.apiKeyBox) : null,
    baseUrl: s.sandbox ? MONEYBAG_SANDBOX_URL : s.liveUrl,
    incomeAccountId: s.incomeAccountId,
    incomeHeadId: s.incomeHeadId,
    methods: s.methods,
  };
}

/**
 * The gateway charge the payer adds to `base`, for the way of paying they
 * chose. No methods set = no charge; one method = that one, nothing to choose.
 */
export function chargeFor(gw: Pick<GatewayConfig, "methods">, base: number, methodId: string | null | undefined): { charge: number; method: PayMethod | null } {
  if (gw.methods.length === 0) return { charge: 0, method: null };
  const method = gw.methods.length === 1 ? gw.methods[0] : gw.methods.find(m => m.id === methodId);
  if (!method) throw ApiError.badRequest("Choose how you will pay.");
  return { charge: totalWithCharge(base, method.rate) - base, method };
}

/** What a payer chooses from: each way of paying with the total it costs (the percentage is not shown). */
export async function listPayChoices(base: number): Promise<Array<{ id: string; label: string; total: number }>> {
  const gw = await getGatewayConfig();
  return gw.methods.map(m => ({ id: m.id, label: m.label, total: totalWithCharge(base, m.rate) }));
}

/** Ready to take payments: switched on and fully configured. */
export async function getActiveGateway(): Promise<GatewayConfig | null> {
  const c = await getGatewayConfig();
  return c.enabled && c.apiKey ? c : null;
}

export async function getGatewaySettings(): Promise<GatewaySettingsDto> {
  const s = await readStored();
  const readable = s.apiKeyBox ? decryptSecret(s.apiKeyBox) !== null : false;
  return {
    // Shown as off until a key is there, whatever was saved for the previous gateway.
    enabled: s.enabled && readable,
    sandbox: s.sandbox,
    hasKey: readable,
    keyUnreadable: Boolean(s.apiKeyBox) && !readable,
    liveUrl: s.liveUrl,
    incomeAccountId: s.incomeAccountId,
    incomeHeadId: s.incomeHeadId,
    methods: s.methods,
  };
}

export async function updateGatewaySettings(input: UpdateGatewayInput, updatedById: number): Promise<GatewaySettingsDto> {
  const current = await readStored();
  const apiKeyBox = input.apiKey ? encryptSecret(input.apiKey) : current.apiKeyBox;
  if (input.enabled && !apiKeyBox) {
    throw ApiError.badRequest("Enter the Moneybag API key before switching online payment on.");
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
    apiKeyBox,
    liveUrl: input.liveUrl || MONEYBAG_LIVE_URL,
    incomeAccountId: input.incomeAccountId,
    incomeHeadId: input.incomeHeadId,
    methods: input.methods,
  };
  await prisma.siteSetting.upsert({
    where: { key: KEY },
    create: { key: KEY, value, updatedById },
    update: { value, updatedById },
  });
  return getGatewaySettings();
}
