import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma, User } from "@/lib/generated/prisma";
import { BCRYPT_ROUNDS } from "@/lib/config/constants";
import { ApiError } from "@/lib/server/http/errors";
import { env } from "@/lib/config/env";
import { GENERAL_PNS_ID, MAX_OWNERS, MEMBERSHIP_FEE_DEFAULT, formatApplicationRef, formatPnsId, memberStatusFromUi, normalizePnsId, MEMBER_DOCUMENTS, PRIVATE_MEMBER_FILES, type MemberDocumentKind, type PrivateMemberFile } from "@/lib/shared/membership";
import type { MembershipStats } from "@/types/api";
import type {
  ImportMemberRow,
  ListMembersQuery,
  MemberLoginInput,
  RegisterMemberInput,
  TrackApplicationInput,
} from "./schema";

/** URLs of the documents uploaded alongside a registration. */
export type RegistrationFiles = {
  nocFile: string | null;
  ownershipProofFile: string | null;
  ownerPhoto: string | null;
  nidFile: string | null;
};

/** Emails that may hold many applications (the office helper); every other email holds one. */
export function isSharedApplicationEmail(email: string): boolean {
  const shared = env.SHARED_APPLICATION_EMAILS.split(",").map(e => e.trim().toLowerCase());
  return shared.includes(email.trim().toLowerCase());
}

/** `email` plus its unique copy (none for a shared email); write both together. */
export const memberEmail = (email: string) => ({ email, emailUnique: isSharedApplicationEmail(email) ? null : email });

/** Whether another member already uses this (non-shared) email. */
export async function memberEmailTaken(email: string): Promise<boolean> {
  if (isSharedApplicationEmail(email)) return false;
  return Boolean(await prisma.user.findUnique({ where: { emailUnique: email }, select: { id: true } }));
}

/** `membershipFee` is decided by the caller from site settings, never by the client. */
export async function registerMember(
  input: RegisterMemberInput,
  files: RegistrationFiles,
  membershipFee: number
): Promise<User> {
  if (await memberEmailTaken(input.email)) throw ApiError.conflict("This email is already registered. Please log in instead.");
  const password = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const associate = input.membershipType === "ASSOCIATE";

  const user = await prisma.user.create({
    data: {
      membershipType: input.membershipType,
      relationToOwner: associate ? (input.relationToOwner ?? null) : null,
      ownerPnsId: associate ? (input.ownerPnsId ?? null) : null,
      sectorNumber: input.sectorNumber,
      roadNumber: input.roadNumber,
      plotNumber: input.plotNumber,
      plotSize: input.plotSize,
      numberOfOwners: input.numberOfOwners,
      ownershipProofType: input.ownershipProofType,
      ownershipProofFile: files.ownershipProofFile,
      nocFile: files.nocFile,
      ownerNameEnglish: input.ownerNameEnglish,
      ownerNameBangla: input.ownerNameBangla || input.ownerNameEnglish,
      contactNumber: input.contactNumber,
      nidNumber: input.nidNumber,
      occupation: input.occupation,
      presentAddress: input.presentAddress,
      permanentAddress: input.permanentAddress,
      ...memberEmail(input.email),
      ownerPhoto: files.ownerPhoto,
      nidFile: files.nidFile,
      password,
      // Paid online through the gateway after submission; manual payment is no longer accepted.
      paymentMethod: "ONLINE",
      paymentStatus: "UNPAID",
      membershipFee,
      agreeDataUse: input.agreeDataUse,
    },
  });
  // The reference uses the row id, so it is set right after the insert.
  return prisma.user.update({
    where: { id: user.id },
    data: { applicationRef: formatApplicationRef(user.id, user.createdAt) },
  });
}

const APPLICATION_REF = /^app-\d{4}-\d+$/i;

/**
 * Returns the member when credentials are valid, otherwise throws 401.
 * Members log in with their email; applications under a shared email
 * (several people) log in with their application number instead.
 */
export async function authenticateMember(input: MemberLoginInput): Promise<User> {
  let user: User | null;
  if (APPLICATION_REF.test(input.email)) {
    user = await prisma.user.findUnique({ where: { applicationRef: input.email.toUpperCase() } });
  } else {
    const found = await prisma.user.findMany({ where: { email: input.email }, take: 2 });
    if (found.length > 1) throw ApiError.unauthorized("This email has several applications. Log in with the application number (APP-…) instead.");
    user = found[0] ?? null;
  }
  if (!user?.password) throw ApiError.unauthorized("Invalid email or password");
  const ok = await bcrypt.compare(input.password, user.password);
  if (!ok) throw ApiError.unauthorized("Invalid email or password");
  return user;
}

export async function listMembers(query: ListMembersQuery = {}): Promise<User[]> {
  const createdAt: Prisma.DateTimeFilter = {};
  if (query.start) createdAt.gte = query.start;
  if (query.end) {
    const end = new Date(query.end);
    end.setHours(23, 59, 59, 999);
    createdAt.lte = end;
  }
  const where: Prisma.UserWhereInput = Object.keys(createdAt).length ? { createdAt } : {};
  return prisma.user.findMany({ where, orderBy: { createdAt: "desc" } });
}

export async function getMemberById(id: number): Promise<User> {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw ApiError.notFound("Member not found");
  return user;
}

export async function updateMemberStatus(id: number, uiStatus: string): Promise<User> {
  const status = memberStatusFromUi(uiStatus);
  if (!status) throw ApiError.badRequest("Invalid status");
  const user = await getMemberById(id);
  // Approval gives a PNS ID to members who don't have one (imported members keep theirs).
  if (status !== "APPROVED" || user.pnsId) return prisma.user.update({ where: { id }, data: { status } });
  for (let attempt = 0; ; attempt++) {
    const pnsId = await nextPnsId(user);
    try {
      return await prisma.user.update({ where: { id }, data: { status, pnsId } });
    } catch (err) {
      // Someone else was approved at the same moment and took this number: take the next one.
      const taken = typeof err === "object" && err !== null && "code" in err && err.code === "P2002";
      if (!taken || attempt >= 4) throw err;
    }
  }
}

/**
 * The next free PNS ID. General: one more than the highest P-number in use.
 * Associate: the plot owner's ID plus the first free number (P00042-1, -2…).
 */
async function nextPnsId(user: User): Promise<string> {
  if (user.membershipType === "ASSOCIATE") {
    const owner = normalizePnsId(user.ownerPnsId);
    if (!owner) throw ApiError.badRequest(`The plot owner's PNS ID ("${user.ownerPnsId || "empty"}") is not valid, so a PNS ID can't be given.`);
    const used = new Set(
      (await prisma.user.findMany({ where: { pnsId: { startsWith: `${owner}-` } }, select: { pnsId: true } })).map(u => u.pnsId)
    );
    for (let n = 1; ; n++) if (!used.has(`${owner}-${n}`)) return `${owner}-${n}`;
  }
  const rows = await prisma.user.findMany({ where: { pnsId: { startsWith: "P" } }, select: { pnsId: true } });
  const highest = rows.reduce((max, r) => Math.max(max, Number(r.pnsId?.match(GENERAL_PNS_ID)?.[1] ?? 0)), 0);
  return formatPnsId(highest + 1);
}

export async function updateMemberPhoto(id: number, ownerPhoto: string): Promise<User> {
  return prisma.user.update({ where: { id }, data: { ownerPhoto } });
}

export async function deleteMember(id: number): Promise<void> {
  await prisma.user.delete({ where: { id } });
}

/** Delete several members; returns who was deleted, for the activity log. */
export async function deleteMembers(ids: number[]): Promise<string[]> {
  const found = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, ownerNameEnglish: true, pnsId: true, applicationRef: true },
  });
  await prisma.user.deleteMany({ where: { id: { in: found.map(u => u.id) } } });
  return found.map(u => [u.ownerNameEnglish, u.pnsId || u.applicationRef].filter(Boolean).join(" · "));
}

/**
 * Staff: change the email a member logs in with. Unlike an import, this never
 * leaves two members on one email: the point of the change is a working login.
 */
export async function updateMemberEmail(id: number, email: string): Promise<User> {
  await getMemberById(id);
  if (!isSharedApplicationEmail(email)) {
    const other = await prisma.user.findFirst({
      where: { email, id: { not: id } },
      select: { ownerNameEnglish: true, pnsId: true, applicationRef: true },
    });
    if (other) throw ApiError.conflict(`This email is already used by ${other.ownerNameEnglish} (${other.pnsId || other.applicationRef}).`);
  }
  return prisma.user.update({ where: { id }, data: memberEmail(email) });
}

export async function getMembershipStats(): Promise<MembershipStats> {
  const groups = await prisma.user.groupBy({ by: ["status"], _count: { _all: true } });
  const count = (status: User["status"]) => groups.find(g => g.status === status)?._count._all ?? 0;
  const active = count("APPROVED");
  const pending = count("PENDING");
  const inactive = count("REJECTED");
  const total = active + pending + inactive;
  return { total, active, pending, inactive, byType: { standard: total } };
}

export type ImportResult = {
  created: number;
  /** Spreadsheet row → new member id, so the browser can attach that row's documents. */
  rows: Array<{ row: number; id: number }>;
  skipped: Array<{ row: number; reason: string }>;
};

/**
 * Excel stores dates as day counts since 1899-12-30; also accept day/month/year
 * as written in Bangladesh ("22/06/2025", "9/5/2025") and ISO dates.
 */
function parseJoined(value: string | number | undefined): Date | undefined {
  if (value === undefined || value === "") return undefined;
  const text = String(value).trim();
  let d: Date;
  if (typeof value === "number" || /^\d+(\.\d+)?$/.test(text)) d = new Date(Math.round((Number(value) - 25569) * 86400 * 1000));
  else {
    const dmy = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (dmy) {
      // Day first (dd/mm/yyyy), unless the second number cannot be a month:
      // then the sheet wrote it US-style, e.g. 5/13/2025 is 13 May.
      let [day, month] = [Number(dmy[1]), Number(dmy[2])];
      if (month > 12 && day <= 12) [day, month] = [month, day];
      d = new Date(Date.UTC(Number(dmy[3]), month - 1, day));
      if (d.getUTCDate() !== day || d.getUTCMonth() !== month - 1) return undefined; // e.g. 31/02
    } else d = new Date(text);
  }
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** Excel drops the leading 0 of a mobile number: 1714178965 → 01714178965. */
function importPhone(value: string | undefined): string {
  const digits = (value ?? "").replace(/[^\d+]/g, "");
  return /^1\d{9}$/.test(digits) ? `0${digits}` : (value ?? "").trim();
}

/** "10 Katha" → "10" (the site adds the unit). */
const importPlotSize = (value: string | undefined) => (value ?? "").replace(/\s*kat+ha\s*$/i, "").trim();

/**
 * Bulk-import the existing member list from a spreadsheet (template on the
 * Members page). Rows are skipped, not failed, when the name is missing or
 * the PNS ID already exists (or, without a PNS ID, the email does), so the
 * same file can be re-imported. A member whose email another member already
 * has (an associate often shares the owner's) is still imported; they log in
 * with their application number. Missing columns are stored as "NA";
 * imported members get a random password (they can't log in until a password
 * is set for them).
 */
export async function importMembers(rows: ImportMemberRow[]): Promise<ImportResult> {
  const result: ImportResult = { created: 0, rows: [], skipped: [] };
  for (const [i, row] of rows.entries()) {
    const line = i + 2; // spreadsheet row number (row 1 is the header)
    const name = row.name?.trim();
    if (!name) {
      result.skipped.push({ row: line, reason: "Name is empty" });
      continue;
    }
    const pnsId = row.pnsId?.trim().toUpperCase() || null;
    if (pnsId && (await prisma.user.findUnique({ where: { pnsId }, select: { id: true } }))) {
      result.skipped.push({ row: line, reason: `PNS ID ${pnsId} already exists` });
      continue;
    }
    const email = row.email?.trim() || null;
    const emailTaken = Boolean(email && (await memberEmailTaken(email)));
    if (emailTaken && !pnsId) {
      result.skipped.push({ row: line, reason: `Email ${email} already exists` });
      continue;
    }
    const associate = /assoc/i.test(row.membershipType || "");
    const owners = Number.parseInt(row.numberOfOwners || "", 10);
    const joinedAt = parseJoined(row.joinedAt);
    const loginEmail = email || `imported+${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: {
        pnsId,
        membershipType: associate ? "ASSOCIATE" : "GENERAL",
        // The plot owner's PNS ID, when the sheet gives one that looks like it.
        ownerPnsId: associate ? normalizePnsId(row.ownerPnsId) : null,
        sectorNumber: row.sector || "NA",
        roadNumber: row.road || "NA",
        plotNumber: row.plot || "NA",
        plotSize: importPlotSize(row.plotSize) || "NA",
        numberOfOwners: Number.isFinite(owners) && owners >= 1 && owners <= MAX_OWNERS ? owners : 1,
        ownershipProofType: "LD_TAX_RECEIPT",
        ownerNameEnglish: name,
        ownerNameBangla: row.nameBangla || name,
        contactNumber: importPhone(row.phone),
        nidNumber: row.nid || "NA",
        occupation: row.occupation || null,
        presentAddress: row.address || "NA",
        permanentAddress: row.address || "NA",
        // A shared email is kept, but not as a unique login.
        ...(emailTaken ? { email: loginEmail, emailUnique: null } : memberEmail(loginEmail)),
        password: await bcrypt.hash(randomUUID(), BCRYPT_ROUNDS),
        paymentMethod: "BKASH",
        paymentStatus: "PAID",
        membershipFee: MEMBERSHIP_FEE_DEFAULT,
        agreeDataUse: false,
        status: memberStatusFromUi(row.status || "active") ?? "APPROVED",
        createdAt: joinedAt,
      },
    });
    await prisma.user.update({ where: { id: user.id }, data: { applicationRef: formatApplicationRef(user.id, user.createdAt) } });
    result.created += 1;
    result.rows.push({ row: line, id: user.id });
  }
  return result;
}

const lastTenDigits = (v: string) => v.replace(/\D/g, "").slice(-10);

/** Where a member's personal document is stored (null when there is none). */
export async function getMemberFileUrl(id: number, kind: PrivateMemberFile): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { id }, select: { ownershipProofFile: true, nidFile: true, nocFile: true, paymentReceipt: true } });
  return user?.[PRIVATE_MEMBER_FILES[kind]] ?? null;
}

/** Staff: put a member's photo, ownership proof or NID on file (replaces the old one). */
export async function setMemberDocument(id: number, kind: MemberDocumentKind, url: string): Promise<User> {
  await getMemberById(id);
  return prisma.user.update({ where: { id }, data: { [MEMBER_DOCUMENTS[kind].field]: url } });
}

/**
 * Public "track my application": the reference number and the phone number on
 * the form must both match. The same answer is given for a wrong reference
 * and a wrong phone, so neither can be guessed on its own.
 */
export async function trackApplication(input: TrackApplicationInput): Promise<User> {
  const user = await prisma.user.findUnique({ where: { applicationRef: input.ref } });
  const phone = lastTenDigits(input.phone);
  if (!user || phone.length < 10 || lastTenDigits(user.contactNumber) !== phone) {
    throw ApiError.notFound("No application matches this reference and phone number.");
  }
  return user;
}
