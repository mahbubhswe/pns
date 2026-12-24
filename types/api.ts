/**
 * API contracts (DTOs) shared by API routes and the React client.
 *
 * Rules:
 *  - Only plain JSON-serialisable types (dates are ISO strings).
 *  - Never export Prisma models from here; map them in `features/<x>/mapper.ts`.
 *  - A change here is an API change: update both the mapper and the consumer.
 */
import type {
  ManagementRole,
  MemberStatus,
  MemberType,
  MemberUiStatus,
  OwnershipProofType,
  PaymentMethod,
  PaymentStatus,
} from "@/lib/shared/membership";
import type { SiteSettings } from "@/lib/shared/settings";
import type { PayField, PayOption, PayPageClosedReason } from "@/lib/shared/paypage";
import type { CardData, CardTemplateShape } from "@/lib/shared/card";
import type { PostAudience } from "@/lib/shared/posts";
import type { PayMethod } from "@/lib/shared/charge";

// ---------------------------------------------------------------------------
// Generic envelopes

export type OkResponse = { ok: true };

export type ApiErrorResponse = {
  ok: false;
  error: string;
  code: string;
  details?: unknown;
};

// ---------------------------------------------------------------------------
// Membership (plot owners)

export type MemberDto = {
  id: number;
  membershipType: MemberType;
  relationToOwner: string | null;
  ownerPnsId: string | null;
  /** Reference given on submission, e.g. APP-2026-00042. */
  applicationRef: string | null;
  /** Membership ID: P00042 (General) or P00042-1 (Associate); imported or given on approval. */
  pnsId: string | null;
  sectorNumber: string;
  roadNumber: string;
  plotNumber: string;
  plotSize: string;
  ownershipProofType: OwnershipProofType;
  ownershipProofFile: string | null;
  ownerNameEnglish: string;
  ownerNameBangla: string;
  contactNumber: string;
  nidNumber: string;
  /** How many people own the plot. */
  numberOfOwners: number;
  /** Checked link to the NOC (associates, or plots with more than one owner). */
  nocFile: string | null;
  /** Current occupation (last position held if retired). */
  occupation: string | null;
  presentAddress: string;
  permanentAddress: string;
  email: string;
  ownerPhoto: string | null;
  /** Photo or scan of the National ID card. */
  nidFile: string | null;
  paymentMethod: PaymentMethod;
  bkashTransactionId: string | null;
  bkashAccountNumber: string | null;
  bankAccountNumberFrom: string | null;
  paymentReceipt: string | null;
  membershipFee: number;
  agreeDataUse: boolean;
  /** Friendly status used by the dashboard: active | pending | inactive. */
  status: MemberUiStatus;
  /** Raw review status stored in the database. */
  statusCode: MemberStatus;
  paymentStatus: PaymentStatus;
  paymentTranId: string | null;
  paymentChannel: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Alias of createdAt kept for the membership grid / CSV export. */
  joinedAt: string;
};

export type MembersListResponse = { members: MemberDto[] };
export type MemberResponse = { member: MemberDto };
export type MemberMutationResponse = OkResponse & { member: MemberDto };

export type MembershipStats = {
  total: number;
  active: number;
  pending: number;
  inactive: number;
  byType: Record<string, number>;
};

export type ImportMembersResponse = OkResponse & {
  count: number;
  /** Imported rows: spreadsheet row number → new member id. */
  created: Array<{ row: number; id: number }>;
  /** Rows not imported (spreadsheet row number + reason). */
  skipped: Array<{ row: number; reason: string }>;
};

export type RegisterMemberResponse = OkResponse & {
  id: number;
  /** Share with the applicant for queries. */
  applicationRef: string;
  message: string;
  /** Gateway checkout page to send the applicant to (online payment). */
  paymentUrl: string;
};

/** Online payment gateway (Moneybag) settings as shown to admins (the API key is never sent). */
export type GatewaySettingsDto = {
  enabled: boolean;
  sandbox: boolean;
  hasKey: boolean;
  /** A key is saved but can't be read (JWT_SECRET changed): enter it again. */
  keyUnreadable: boolean;
  /** Address of the live API. */
  liveUrl: string;
  /** Cash/bank account online payments are recorded into; null = not recorded automatically. */
  incomeAccountId: number | null;
  /** Income head for membership fees; null = "Membership Fee". */
  incomeHeadId: number | null;
  /** Ways of paying with the gateway's percentage for each; the payer pays it on top. Empty = no charge added. */
  methods: PayMethod[];
};
/** What a payer chooses from before going to the gateway: the total is all they see. */
export type PayChoice = { id: string; label: string; total: number };
export type PayChoicesResponse = { choices: PayChoice[] };
export type GatewaySettingsResponse = { gateway: GatewaySettingsDto; /** Earlier online payments just added to the accounts by this save. */ caughtUp?: number };

/** Email (SMTP) settings as shown to admins (the password is never sent). */
export type MailSettingsDto = {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  fromName: string;
  fromEmail: string;
  hasPassword: boolean;
  /** A password is saved but can't be read (JWT_SECRET changed): enter it again. */
  passwordUnreadable: boolean;
  /** What email is sent with right now. */
  activeSource: "dashboard" | "environment" | "none";
  /** The server has its own SMTP settings to fall back on. */
  hasServerDefault: boolean;
};
export type MailSettingsResponse = { mail: MailSettingsDto };
export type TestMailResponse = OkResponse & { source: "dashboard" | "environment" };
export type StartPaymentResponse = { paymentUrl: string };

export type MemberLoginResponse = OkResponse & {
  user: { id: number; email: string; name: string; status: MemberStatus };
};

/** Public "track my application" answer. Only what the applicant already knows, plus the status. */
export type TrackApplicationDto = {
  ref: string;
  name: string;
  membershipType: "GENERAL" | "ASSOCIATE";
  status: MemberStatus;
  submittedAt: string;
  /** Set once approved. */
  pnsId: string | null;
  paymentStatus: PaymentStatus;
  membershipFee: number;
};
export type TrackApplicationResponse = { application: TrackApplicationDto };

/** Bulk delete: the members that were removed, as "Name · PNS ID". */
export type DeleteMembersResponse = OkResponse & { deleted: string[] };

/** Staff-created password set-up link for a member. */
export type PasswordLinkResponse = OkResponse & { url: string; expiresInDays: number; emailed: boolean; emailable: boolean };

export type ProfileResponse = OkResponse & {
  profile: MemberDto;
  /** Set when a staff user is viewing this profile via "log in as". */
  impersonatedBy: ImpersonatorDto | null;
};
export type UploadResponse = OkResponse & { url: string };

// ---------------------------------------------------------------------------
// Management users (dashboard accounts)

export type ManagementUserDto = {
  id: number;
  photoUrl: string | null;
  name: string;
  phone: string;
  address: string | null;
  /** Legacy enum kept in sync with the assigned role. */
  role: ManagementRole;
  roleId: number | null;
  roleName: string;
  permissions: string[];
  isActive: boolean;
  lastLoginAt: string | null;
  email: string;
  title: string | null;
  created: string;
};

/** The signed-in staff member, as returned by GET /api/admin/me. */
export type AdminMeDto = {
  id: number;
  name: string;
  email: string;
  title: string | null;
  photoUrl: string | null;
  roleId: number | null;
  roleName: string;
  permissions: string[];
  /** Set when another staff user is logged in as this one via "log in as". */
  impersonatedBy: ImpersonatorDto | null;
};
export type AdminMeResponse = { admin: AdminMeDto };

export type RoleDto = {
  id: number;
  name: string;
  description: string | null;
  permissions: string[];
  isSystem: boolean;
  userCount: number;
  updatedAt: string;
};
export type RolesListResponse = { roles: RoleDto[] };
export type RoleMutationResponse = OkResponse & { role: RoleDto };

export type ManagementUsersListResponse = { users: ManagementUserDto[] };
export type ManagementUserResponse = { user: ManagementUserDto };
export type ManagementUserCreatedResponse = OkResponse & { admin: ManagementUserDto };
export type ManagementUserUpdatedResponse = OkResponse & { user: ManagementUserDto };

export type AdminLoginResponse = OkResponse & {
  admin: { id: number; email: string; name: string; role: ManagementRole };
};

// ---------------------------------------------------------------------------
// "Log in as" (impersonation)

export type ImpersonatorDto = { id: number; name: string };
/** Where the browser should go next (the target's home page). */
export type ImpersonationResponse = OkResponse & { redirectTo: string };

// ---------------------------------------------------------------------------
// Posts

export type PostDto = {
  id: number;
  title: string;
  content: string | null;
  coverUrl: string | null;
  published: boolean;
  audience: PostAudience;
  created: string;
};

/** A post as the website shows it (never drafts or staff-only posts). */
export type PublicPostDto = {
  id: number;
  title: string;
  /** Plain-text summary. */
  excerpt: string;
  /** Sanitised HTML body; only on the detail page. */
  contentHtml: string | null;
  coverUrl: string | null;
  membersOnly: boolean;
  created: string;
};

export type PostsListResponse = { posts: PostDto[] };
export type PostResponse = { post: PostDto };
export type PostMutationResponse = OkResponse & { post: PostDto };

// ---------------------------------------------------------------------------
// Previews (guideline PDF shown on the registration page)

export type PreviewDto = {
  id: number;
  title: string | null;
  fileUrl: string;
  createdAt: string;
};

export type PreviewCreatedResponse = OkResponse & { preview: PreviewDto };
export type LatestPreviewResponse = { url: string };

// ---------------------------------------------------------------------------
// First-run setup & site settings

export type SetupStatusResponse = { needsSetup: boolean };

export type SettingsResponse = { settings: SiteSettings };
export type SettingsUpdatedResponse = OkResponse & { settings: SiteSettings };

// ---------------------------------------------------------------------------
// Dashboard

export type RecentMemberDto = {
  id: number;
  ownerNameEnglish: string;
  email: string;
  sectorNumber: string;
  plotNumber: string;
  ownerPhoto: string | null;
  status: MemberUiStatus;
  createdAt: string;
};

export type DashboardStats = MembershipStats & {
  adminUsers: number;
  postsTotal: number;
  postsPublished: number;
  postsDraft: number;
  /** Registrations per month for the last 12 months, oldest first ("YYYY-MM"). */
  monthly: Array<{ key: string; count: number }>;
  recent: RecentMemberDto[];
};

// ---------------------------------------------------------------------------
// Accounting

export type FundAccountType = "CASH" | "BANK" | "MOBILE_BANKING";
export type LedgerHeadType = "INCOME" | "EXPENSE";
export type VoucherType = "INCOME" | "EXPENSE" | "TRANSFER";
export type VoucherStatus = "POSTED" | "VOID";

export type FundAccountDto = {
  id: number;
  name: string;
  type: FundAccountType;
  accountNumber: string | null;
  institution: string | null;
  branch: string | null;
  notes: string | null;
  isActive: boolean;
  openingBalance: number;
  balance: number;
  voucherCount: number;
};
export type FundAccountsResponse = { accounts: FundAccountDto[] };
export type FundAccountMutationResponse = OkResponse & { account: FundAccountDto };

export type LedgerHeadDto = {
  id: number;
  name: string;
  code: string | null;
  type: LedgerHeadType;
  description: string | null;
  isActive: boolean;
  isSystem: boolean;
  voucherCount: number;
  total: number;
};
export type LedgerHeadsResponse = { heads: LedgerHeadDto[] };
export type LedgerHeadMutationResponse = OkResponse & { head: LedgerHeadDto };

export type VoucherDto = {
  id: number;
  voucherNo: string;
  type: VoucherType;
  status: VoucherStatus;
  /** YYYY-MM-DD */
  date: string;
  amount: number;
  headId: number | null;
  headName: string | null;
  headCode: string | null;
  accountId: number;
  accountName: string | null;
  toAccountId: number | null;
  toAccountName: string | null;
  partyName: string | null;
  reference: string | null;
  description: string | null;
  attachmentUrl: string | null;
  memberId: number | null;
  memberName: string | null;
  createdBy: string | null;
  voidReason: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
  createdAt: string;
};
export type VouchersResponse = {
  vouchers: VoucherDto[];
  totals: { income: number; expense: number; transfer: number; count: number };
};
export type VoucherResponse = { voucher: VoucherDto };
export type VoucherMutationResponse = OkResponse & { voucher: VoucherDto };

export type HeadTotalDto = { headId: number | null; code: string | null; name: string; type: LedgerHeadType; amount: number; count: number };
export type AccountBalanceDto = { accountId: number; name: string; type: FundAccountType; amount: number };

export type AccountingSummary = {
  asOf: string;
  totalBalance: number;
  balances: Array<{ id: number; name: string; type: FundAccountType; balance: number; accountNumber: string | null }>;
  month: { income: number; expense: number; net: number };
  year: { income: number; expense: number; net: number; topExpenses: HeadTotalDto[]; topIncome: HeadTotalDto[] };
  trend: Array<{ key: string; label: string; income: number; expense: number }>;
  recent: VoucherDto[];
  approvedMembersWithoutFeeEntry: number;
};

export type MemberFeeSyncPreview = { count: number; total: number; byMethod: { BKASH: number; BANK: number } };
export type MemberFeeSyncResponse = OkResponse & { created: number; skipped: number };

export type IncomeExpenditureReport = { income: HeadTotalDto[]; expense: HeadTotalDto[]; totalIncome: number; totalExpense: number; surplus: number };
export type ReceiptsPaymentsReport = {
  opening: AccountBalanceDto[];
  openingTotal: number;
  receipts: HeadTotalDto[];
  totalReceipts: number;
  payments: HeadTotalDto[];
  totalPayments: number;
  closing: AccountBalanceDto[];
  closingTotal: number;
  debitTotal: number;
  creditTotal: number;
};
export type CashBookReport = {
  account: { id: number; name: string; type: FundAccountType; accountNumber: string | null };
  opening: number;
  rows: Array<{ id: number; date: string; voucherNo: string; type: VoucherType; particulars: string; reference: string | null; receipt: number; payment: number; balance: number }>;
  totalReceipts: number;
  totalPayments: number;
  closing: number;
};
export type HeadLedgerReport = {
  head: { id: number; name: string; code: string | null; type: LedgerHeadType };
  rows: Array<{ id: number; date: string; voucherNo: string; party: string; account: string | null; description: string | null; reference: string | null; amount: number; cumulative: number }>;
  total: number;
};
export type DayBookReport = {
  rows: Array<VoucherDto & { particulars: string }>;
  totals: { income: number; expense: number; transfer: number; voided: number };
};
export type TrialBalanceReport = {
  rows: Array<{ group: string; code: string | null; name: string; debit: number; credit: number }>;
  totalDebit: number;
  totalCredit: number;
  balanced: boolean;
};
export type BalanceSheetReport = {
  assets: Array<{ name: string; group: string; amount: number }>;
  totalAssets: number;
  fund: { openingFund: number; accumulatedSurplus: number; total: number };
  balanced: boolean;
};
export type MonthlySummaryReport = {
  year: number;
  months: Array<{ month: number; label: string; income: number; expense: number; net: number }>;
  totals: { income: number; expense: number; net: number };
};

export type ReportType =
  | "income-expenditure"
  | "receipts-payments"
  | "cash-book"
  | "head-ledger"
  | "day-book"
  | "trial-balance"
  | "balance-sheet"
  | "monthly-summary";

export type ReportResponse =
  | { type: "income-expenditure"; period: ReportPeriod; data: IncomeExpenditureReport }
  | { type: "receipts-payments"; period: ReportPeriod; data: ReceiptsPaymentsReport }
  | { type: "cash-book"; period: ReportPeriod; data: CashBookReport }
  | { type: "head-ledger"; period: ReportPeriod; data: HeadLedgerReport }
  | { type: "day-book"; period: ReportPeriod; data: DayBookReport }
  | { type: "trial-balance"; period: ReportPeriod; data: TrialBalanceReport }
  | { type: "balance-sheet"; period: ReportPeriod; data: BalanceSheetReport }
  | { type: "monthly-summary"; period: ReportPeriod; data: MonthlySummaryReport };
export type ReportPeriod = { from: string | null; to: string };

// ---------------------------------------------------------------------------
// Executive committee

export type CommitteeMemberDto = {
  id: number;
  name: string;
  position: string;
  bio: string | null;
  photoUrl: string | null;
  phone: string | null;
  email: string | null;
  sortOrder: number;
  /** Hidden entries stay in the dashboard but not on the website. */
  isActive: boolean;
};
export type CommitteeListResponse = { members: CommitteeMemberDto[] };
export type CommitteeMutationResponse = OkResponse & { member: CommitteeMemberDto };

// ---------------------------------------------------------------------------
// Society documents

export type SiteDocumentDto = {
  id: number;
  title: string;
  description: string | null;
  fileName: string | null;
  isPdf: boolean;
  audience: PostAudience;
  sortOrder: number;
  /** Access-checked inline view URL (the storage URL is never exposed). */
  viewUrl: string;
  createdAt: string;
};
export type DocumentsListResponse = { documents: SiteDocumentDto[] };
export type DocumentMutationResponse = OkResponse & { document: SiteDocumentDto };

// ---- Payment pages (admin-built collection pages) ----
export type PayPageStats = { paidCount: number; paidQuantity: number; paidAmount: number };
export type PayPageDto = {
  id: number;
  slug: string;
  title: string;
  coverImage: string | null;
  description: string;
  options: PayOption[];
  fields: PayField[];
  allowQuantity: boolean;
  membersOnly: boolean;
  isOpen: boolean;
  closesAt: string | null;
  maxQuantity: number | null;
  thankYou: string;
  /** Groups pages in reports ("Picnic", "Annual meeting"); empty = none. */
  category: string;
  eventDate: string | null;
  venue: string;
  /** The card payers can download; null = no card. */
  cardTemplateId: number | null;
  createdAt: string;
  updatedAt: string;
  stats: PayPageStats;
  /** Worked out on the server: taking payments, switched off, past its date, or sold out. */
  state: "open" | "off" | "deadline" | "full";
};
/** What a visitor's browser gets: no internal ids or totals. */
export type PublicPayPageDto = {
  slug: string;
  title: string;
  coverImage: string | null;
  description: string;
  options: PayOption[];
  fields: PayField[];
  allowQuantity: boolean;
  membersOnly: boolean;
  closesAt: string | null;
  closedReason: PayPageClosedReason;
  spotsLeft: number | null;
};
/** One line of a member's payment history: the membership fee or something paid on a payment page. */
export type MemberPaymentDto = {
  key: string;
  kind: "membership" | "page";
  title: string;
  /** What was bought, e.g. "Adult × 2, Child × 1". */
  detail: string | null;
  ref: string | null;
  amount: number;
  status: PaymentStatus;
  channel: string | null;
  tranId: string | null;
  /** When it was paid (or, if not paid, when it was started). */
  date: string;
  /** Where the entry card for this payment can be opened; null = no card. */
  cardUrl: string | null;
  /** Set when the payment was for an event (a page that gives a card). */
  /** `upcoming`: the event day has not passed yet (Bangladesh time). */
  event: { date: string | null; venue: string; upcoming: boolean } | null;
  /** The card itself, to preview and save on the profile; only for upcoming events. */
  card: CardViewDto | null;
  /** For a payment-page payment that is not paid yet: the page to pay it on. */
  payUrl: string | null;
  /** For a payment-page payment that is not paid yet: pay it again straight at the gateway. */
  paymentId: number | null;
};
export type MemberPaymentsResponse = { payments: MemberPaymentDto[]; totalPaid: number };

export type PagePaymentDto = {
  id: number;
  ref: string;
  name: string;
  phone: string;
  email: string | null;
  memberId: number | null;
  items: Array<{ label: string; amount: number; qty: number }>;
  answers: Array<{ label: string; value: string }>;
  quantity: number;
  amount: number;
  status: PaymentStatus;
  tranId: string | null;
  channel: string | null;
  paidAt: string | null;
  createdAt: string;
  /** Secret of the card link / QR code (staff only). */
  cardToken: string | null;
  /** Where the entry card can be opened; null when unpaid or the page has no card. */
  cardUrl: string | null;
  checkedInAt: string | null;
};

/** A card design payment pages can hand out. */
export type CardTemplateDto = CardTemplateShape & {
  id: number;
  name: string;
  /** Number of payment pages using it. */
  usedBy: number;
  updatedAt: string;
};
export type CardTemplatesResponse = { templates: CardTemplateDto[] };
export type CardTemplateResponse = OkResponse & { template: CardTemplateDto };

/** Everything the public card page needs to draw one payer's card. */
export type CardViewDto = {
  token: string;
  title: string;
  ref: string;
  template: CardTemplateShape;
  data: CardData;
};

/** What staff see when they scan a card at the gate. */
export type CheckinDto = {
  ref: string;
  title: string;
  name: string;
  phone: string;
  pnsId: string | null;
  /** The member's photo, to compare with the person at the gate. */
  photo: string | null;
  items: string;
  quantity: number;
  amount: number;
  paid: boolean;
  checkedInAt: string | null;
  checkedInBy: string | null;
};
/** How many of an event's paid people have come in. */
export type GateStats = { title: string; arrivedPeople: number; totalPeople: number; arrivedCards: number; totalCards: number };
/**
 * What the unattended gate screen shows after a scan.
 * ok = let in now; used = this card already came in; unpaid = not paid for;
 * other = a card for a different event; unknown = not one of our cards.
 */
export type GateScanResult = "ok" | "used" | "unpaid" | "other" | "unknown";
export type GateScanResponse = OkResponse & {
  result: GateScanResult;
  name: string | null;
  pnsId: string | null;
  photo: string | null;
  items: string | null;
  quantity: number | null;
  /** When the card first came in (for "used"). */
  checkedInAt: string | null;
  /** The event the card belongs to (for "other"). */
  cardEvent: string | null;
  stats: GateStats;
};
export type GateStatsResponse = { stats: GateStats };
/** An event the gate screen can be opened for. */
export type GatePageDto = { id: number; title: string; eventDate: string | null; venue: string; totalPeople: number; arrivedPeople: number };

export type ReissueCardResponse = OkResponse & { cardToken: string };
export type CheckinResponse = OkResponse & { checkin: CheckinDto; /** It had been checked in before this request. */ already: boolean };
export type PayPagesResponse = { pages: PayPageDto[] };
export type PayPageResponse = OkResponse & { page: PayPageDto };
export type PagePaymentsResponse = { page: PayPageDto; payments: PagePaymentDto[] };
/** The logged-in member a payment is made as; taken from their profile, never typed. */
export type PayerDto = {
  name: string;
  phone: string;
  email: string | null;
  pnsId: string | null;
  /** Why this member may not pay yet (not approved / fee unpaid); null = may pay. */
  blocked: string | null;
};
export type SubmitPayPageResponse = { paymentUrl: string; ref: string };

/** One line of the activity log. */
export type ActivityDto = {
  id: number;
  at: string;
  category: string;
  summary: string;
  /** staff | member | visitor */
  actorType: string;
  actorName: string;
  /** Staff user behind a "log in as" session. */
  viaName: string | null;
  targetName: string | null;
  /** False for a refused action (e.g. a failed login). */
  ok: boolean;
  /** What was sent, in short: "status: approved". */
  changes: string | null;
  error: string | null;
  ip: string | null;
};
export type ActivityListResponse = { items: ActivityDto[]; more: boolean };
