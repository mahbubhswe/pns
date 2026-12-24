"use client";

import React from "react";
import useSWR from "swr";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import Swal from "sweetalert2";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import DescriptionRounded from "@mui/icons-material/DescriptionRounded";
import LoginRounded from "@mui/icons-material/LoginRounded";
import KeyRounded from "@mui/icons-material/KeyRounded";
import PasswordRounded from "@mui/icons-material/PasswordRounded";
import AlternateEmailRounded from "@mui/icons-material/AlternateEmailRounded";
import MoreHorizRounded from "@mui/icons-material/MoreHorizRounded";
import PageGate from "@/components/dashboard/PageGate";
import { PageHeader, StatusChip } from "@/components/dashboard/ui";
import { apiDelete, apiPatch, apiPost, apiPostForm, apiPut, errorMessage, getJSON } from "@/lib/api";
import { shrinkImage } from "@/components/register/shrink";
import { useAdmin } from "@/lib/useAdmin";
import { loginAsMember } from "@/lib/impersonate";
import { formatDate, initials, money, photoSrc } from "@/lib/format";
import PaymentHistory from "@/components/payment/PaymentHistory";
import type { MemberDto as Member, MemberPaymentsResponse, MemberResponse, PasswordLinkResponse, VouchersResponse } from "@/types/api";
import { PAYMENT_STATUS_LABELS, type MemberDocumentKind, type MemberUiStatus } from "@/lib/shared/membership";

const PROOF: Record<string, string> = {
  LD_TAX_RECEIPT: "LD tax receipt",
  MUTATION_PAPER: "Mutation paper",
  BDS_KHATIAN: "BDS khatian",
};

export default function MemberDetailPage() {
  const router = useRouter();
  const theme = useTheme();
  const { id } = useParams<{ id: string }>();
  const { admin, can } = useAdmin();
  const [menuEl, setMenuEl] = React.useState<HTMLElement | null>(null);
  const [tab, setTab] = React.useState<"details" | "payments" | "documents">("details");
  const canImpersonate = can("members.impersonate") && !admin?.impersonatedBy;
  const hasMenu = can("members.manage") || canImpersonate || can("members.delete");
  const { data, isLoading, error, mutate } = useSWR<MemberResponse>(id ? `/api/memberships/${id}` : null, getJSON);
  const p: Member | undefined = data?.member;
  // The DTO carries both: `status` (active/pending/inactive, what PATCH expects) and `statusCode` (DB enum).
  const uiStatus: MemberUiStatus = p?.status ?? "pending";
  const { data: fees } = useSWR<VouchersResponse>(
    p && can("accounting.view") ? `/api/accounting/vouchers?memberId=${p.id}` : null,
    getJSON
  );

  const { data: payments } = useSWR<MemberPaymentsResponse>(p ? `/api/memberships/${p.id}/payments` : null, getJSON);

  const paidCount = payments?.payments.filter(x => x.status === "PAID").length ?? 0;

  async function setStatus(next: MemberUiStatus) {
    const words = { active: "approve", inactive: "reject", pending: "move back to pending" }[next];
    const result = await Swal.fire({
      title: `${words[0].toUpperCase()}${words.slice(1)} ${p?.ownerNameEnglish}?`,
      text:
        next === "active"
          ? "They will become an approved member of the society."
          : next === "inactive"
            ? "The application will be marked as rejected. You can change this later."
            : "The application goes back to the review queue.",
      icon: next === "inactive" ? "warning" : "question",
      showCancelButton: true,
      confirmButtonText: `Yes, ${words}`,
      confirmButtonColor: next === "inactive" ? "#D23B3B" : "#0F6E56",
    });
    if (!result.isConfirmed) return;
    try {
      await apiPatch(`/api/memberships/${id}`, { status: next });
      await mutate();
      Swal.fire({ icon: "success", title: "Status updated", timer: 1200, showConfirmButton: false });
    } catch (e) {
      Swal.fire({ icon: "error", title: "Failed", text: errorMessage(e, "Could not update status") });
    }
  }

  const [uploading, setUploading] = React.useState<MemberDocumentKind | null>(null);
  /** Put a document on file for this member (photos are made smaller first). */
  async function uploadDoc(kind: MemberDocumentKind, file: File) {
    if (!p) return;
    setUploading(kind);
    try {
      const fd = new FormData();
      fd.append("kind", kind);
      fd.append("file", await shrinkImage(file));
      await apiPostForm(`/api/memberships/${p.id}/documents`, fd);
      await mutate();
    } catch (e) {
      Swal.fire({ icon: "error", title: "Upload failed", text: errorMessage(e, "Could not upload the file") });
    } finally {
      setUploading(null);
    }
  }

  /** A 7-day link the member opens to set their password (imported members have none). */
  async function passwordLink() {
    if (!p) return;
    const emailable = !/^imported\+.*@example\.com$/i.test(p.email);
    const ask = await Swal.fire({
      title: "Password set-up link",
      text: emailable
        ? `Create a link ${p.ownerNameEnglish} can open to set a new password. Send it by email too?`
        : `${p.ownerNameEnglish} has no email on record. Create a link to share by WhatsApp or SMS? They will choose their login email when they open it.`,
      icon: "question",
      showCancelButton: true,
      showDenyButton: emailable,
      confirmButtonText: emailable ? "Create & email" : "Create link",
      denyButtonText: "Create only",
      confirmButtonColor: "#0F6E56",
      denyButtonColor: "#5B6B64",
    });
    if (ask.isDismissed) return;
    try {
      const res = await apiPost<PasswordLinkResponse>(`/api/memberships/${id}/password-link`, { sendEmail: emailable && ask.isConfirmed });
      const copied = await navigator.clipboard?.writeText(res.url).then(() => true, () => false);
      await Swal.fire({
        icon: "success",
        title: res.emailed ? "Link emailed" : "Link created",
        text: `${res.emailed ? `Sent to ${p.email}. ` : emailable && ask.isConfirmed ? "The email could not be sent. " : ""}${copied ? "Copied to the clipboard. " : ""}It works for ${res.expiresInDays} days, once.`,
        input: "text",
        inputValue: res.url,
        inputAttributes: { readonly: "true" },
      });
    } catch (e) {
      Swal.fire({ icon: "error", title: "Failed", text: errorMessage(e, "Could not create the link") });
    }
  }

  /** Change the email the member logs in with (e.g. it was shared, or never worked). */
  async function changeEmail() {
    if (!p) return;
    const placeholder = /^imported\+.*@example\.com$/i.test(p.email);
    const ask = await Swal.fire({
      title: "Login email",
      text: `${p.ownerNameEnglish} will log in with this email. Their password stays the same.`,
      input: "email",
      inputValue: placeholder ? "" : p.email,
      inputPlaceholder: "name@example.com",
      inputAttributes: { autocapitalize: "off", autocomplete: "off", "aria-label": "Login email" },
      showCancelButton: true,
      confirmButtonText: "Save",
      confirmButtonColor: "#0F6E56",
    });
    const email = String(ask.value ?? "").trim().toLowerCase();
    if (!ask.isConfirmed || !email || email === p.email) return;
    try {
      await apiPut(`/api/memberships/${id}/email`, { email });
      await mutate();
      Swal.fire({ icon: "success", title: "Email changed", timer: 1200, showConfirmButton: false });
    } catch (e) {
      Swal.fire({ icon: "error", title: "Not changed", text: errorMessage(e, "Could not change the email") });
    }
  }

  /** Set the password for a member who has no working email to receive a link. */
  async function setPassword() {
    if (!p) return;
    const ask = await Swal.fire({
      title: "Set a password",
      text: `Choose a password for ${p.ownerNameEnglish} and give it to them yourself. Their old password stops working.`,
      input: "text",
      inputPlaceholder: "At least 8 characters",
      inputAttributes: { autocapitalize: "off", autocomplete: "off", spellcheck: "false", "aria-label": "New password" },
      inputValidator: v => (v.length >= 8 ? null : "Use at least 8 characters"),
      showCancelButton: true,
      confirmButtonText: "Set password",
      confirmButtonColor: "#0F6E56",
    });
    if (!ask.isConfirmed || !ask.value) return;
    try {
      await apiPut(`/api/memberships/${id}/password`, { password: ask.value });
      Swal.fire({ icon: "success", title: "Password set", text: `${p.ownerNameEnglish} can now log in with ${[/^imported\+.*@example\.com$/i.test(p.email) ? null : p.email, p.applicationRef].filter(Boolean).join(" or ")} and this password.` });
    } catch (e) {
      Swal.fire({ icon: "error", title: "Not set", text: errorMessage(e, "Could not set the password") });
    }
  }

  async function onDelete() {
    const result = await Swal.fire({
      title: "Delete this member record?",
      text: "This permanently removes the application and cannot be undone.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Yes, delete",
      confirmButtonColor: "#D23B3B",
    });
    if (!result.isConfirmed) return;
    try {
      await apiDelete(`/api/memberships/${id}`);
      await Swal.fire({ title: "Deleted", icon: "success", timer: 1200, showConfirmButton: false });
      router.push("/dashboard/membership");
    } catch (e) {
      Swal.fire({ title: "Failed", text: errorMessage(e, "Could not delete member."), icon: "error" });
    }
  }

  return (
    <PageGate title={p?.ownerNameEnglish || "Member"} permission="members.view">
      <PageHeader
        crumbs={[{ label: "Members", href: "/dashboard/membership" }, { label: p?.ownerNameEnglish || "Member" }]}
        title={p?.ownerNameEnglish || "Member"}
        actions={
          p && hasMenu ? (
            <>
              <IconButton aria-label="More actions" onClick={e => setMenuEl(e.currentTarget)} sx={{ border: 1, borderColor: "divider" }}>
                <MoreHorizRounded />
              </IconButton>
              <Menu anchorEl={menuEl} open={Boolean(menuEl)} onClose={() => setMenuEl(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }} slotProps={{ paper: { sx: { mt: 1, minWidth: 260, borderRadius: 3 } } }}>
                {can("members.manage") && (
                  <MenuItem
                    onClick={() => {
                      setMenuEl(null);
                      passwordLink();
                    }}
                  >
                    <ListItemIcon>
                      <KeyRounded fontSize="small" />
                    </ListItemIcon>
                    <ListItemText primary="Password set-up link" secondary="For a member who can't log in" />
                  </MenuItem>
                )}
                {can("members.manage") && (
                  <MenuItem
                    onClick={() => {
                      setMenuEl(null);
                      setPassword();
                    }}
                  >
                    <ListItemIcon>
                      <PasswordRounded fontSize="small" />
                    </ListItemIcon>
                    <ListItemText primary="Set a password" secondary="For a member without a working email" />
                  </MenuItem>
                )}
                {can("members.manage") && (
                  <MenuItem
                    onClick={() => {
                      setMenuEl(null);
                      changeEmail();
                    }}
                  >
                    <ListItemIcon>
                      <AlternateEmailRounded fontSize="small" />
                    </ListItemIcon>
                    <ListItemText primary="Change login email" secondary="Replace a shared or wrong email" />
                  </MenuItem>
                )}
                {canImpersonate && (
                  <MenuItem
                    onClick={() => {
                      setMenuEl(null);
                      loginAsMember(p);
                    }}
                  >
                    <ListItemIcon>
                      <LoginRounded fontSize="small" />
                    </ListItemIcon>
                    <ListItemText primary="Log in as this member" secondary="See their profile as they do" />
                  </MenuItem>
                )}
                {can("members.delete") && <Divider />}
                {can("members.delete") && (
                  <MenuItem
                    onClick={() => {
                      setMenuEl(null);
                      onDelete();
                    }}
                    sx={{ color: "error.main" }}
                  >
                    <ListItemIcon>
                      <DeleteOutlineRounded fontSize="small" color="error" />
                    </ListItemIcon>
                    <ListItemText primary="Delete this record" secondary="Only for duplicates or test entries" />
                  </MenuItem>
                )}
              </Menu>
            </>
          ) : undefined
        }
      />
      {isLoading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
          <CircularProgress />
        </Box>
      ) : error || !p ? (
        <Alert severity="warning">We couldn&apos;t load this member. They may have been removed.</Alert>
      ) : (
        /* One surface: who they are and the decision on top, then the facts in plain rows. */
        <Card sx={{ overflow: "hidden" }}>
          {/* Who + decision */}
          <Stack direction={{ xs: "column", md: "row" }} spacing={{ xs: 2, md: 3 }} alignItems={{ md: "center" }} sx={{ p: { xs: 2, md: 3 } }}>
            {/* The photo is the member's uploaded photo: click to open it full size. */}
            <Tooltip title={p.ownerPhoto ? "Open the photo full size" : ""}>
              <Box
                component={p.ownerPhoto ? "a" : "div"}
                {...(p.ownerPhoto ? { href: p.ownerPhoto, target: "_blank", rel: "noreferrer", "aria-label": "Open the member's photo full size" } : {})}
                sx={{ p: "3px", borderRadius: "50%", border: `2px solid ${STATUS_COLOR[uiStatus]}`, flexShrink: 0, alignSelf: { xs: "flex-start", md: "center" }, display: "block", transition: "transform .2s ease", ...(p.ownerPhoto && { cursor: "zoom-in", "&:hover": { transform: "scale(1.04)" } }) }}
              >
                <Avatar src={photoSrc(p.ownerPhoto)} sx={{ width: 72, height: 72, fontSize: 24, fontWeight: 700, bgcolor: alpha(theme.palette.primary.main, 0.12), color: "primary.main" }}>
                  {initials(p.ownerNameEnglish)}
                </Avatar>
              </Box>
            </Tooltip>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <StatusChip status={p.status} size="medium" />
                {p.membershipType === "ASSOCIATE" && <Chip size="small" variant="outlined" label="Associate" />}
              </Stack>
              {p.ownerNameBangla && p.ownerNameBangla !== p.ownerNameEnglish && (
                <Typography sx={{ fontFamily: "var(--font-hind), sans-serif", fontSize: 18, mt: 0.75 }}>{p.ownerNameBangla}</Typography>
              )}
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {[p.pnsId, p.applicationRef].filter(Boolean).join(", ") || "No ID yet"}. Applied {formatDate(p.createdAt, "long")}.
              </Typography>
            </Box>
            {can("members.manage") && (
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ flexShrink: 0 }}>
                {uiStatus !== "active" && (
                  <Button variant="contained" startIcon={<CheckCircleRounded />} onClick={() => setStatus("active")}>
                    Approve
                  </Button>
                )}
                {uiStatus !== "inactive" && (
                  <Button color="error" onClick={() => setStatus("inactive")}>
                    Reject
                  </Button>
                )}
                {uiStatus !== "pending" && (
                  <Button color="inherit" onClick={() => setStatus("pending")} sx={{ color: "text.secondary" }}>
                    Back to pending
                  </Button>
                )}
              </Stack>
            )}
          </Stack>

          {/* The four things staff look for first. */}
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" }, borderTop: 1, borderColor: "divider", bgcolor: alpha(theme.palette.text.primary, 0.02) }}>
            <Fact label="Plot" value={plotOf(p)} />
            <Fact
              label="Phone"
              value={
                p.contactNumber ? (
                  <Typography component="a" href={`tel:${p.contactNumber.replace(/[^\d+]/g, "")}`} sx={{ ...linkSx, fontSize: 15 }}>
                    {p.contactNumber}
                  </Typography>
                ) : (
                  "—"
                )
              }
            />
            <Fact
              label="Membership fee"
              value={money(p.membershipFee, { decimals: false })}
              note={PAYMENT_STATUS_LABELS[p.paymentStatus]}
              noteColor={p.paymentStatus === "PAID" ? "success.main" : p.paymentStatus === "FAILED" ? "error.main" : "warning.dark"}
            />
            <Fact label="Paid in total" value={payments ? money(payments.totalPaid, { decimals: false }) : "…"} note={payments ? `${paidCount} payment${paidCount === 1 ? "" : "s"}` : undefined} />
          </Box>

          <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons={false} sx={{ px: { xs: 1, md: 2 }, borderTop: 1, borderBottom: 1, borderColor: "divider", minHeight: 46, "& .MuiTab-root": { minHeight: 46, textTransform: "none", fontWeight: 700, fontSize: 14.5 } }}>
            <Tab value="details" label="Details" />
            <Tab value="payments" label={`Payments${payments ? ` (${payments.payments.length})` : ""}`} />
            <Tab value="documents" label="Documents" />
          </Tabs>

          <Box sx={{ maxWidth: 760 }}>
            {tab === "details" && (
            <Box>
              <Group title="Contact">
                <Field label="Email">
                  <Typography component="a" href={`mailto:${p.email}`} sx={{ ...linkSx, wordBreak: "break-all" }}>
                    {p.email}
                  </Typography>
                </Field>
                <Field label="Present address">{p.presentAddress || "—"}</Field>
                {p.permanentAddress && p.permanentAddress !== p.presentAddress && <Field label="Permanent address">{p.permanentAddress}</Field>}
              </Group>

              <Group title="Plot" divided>
                <Field label="Location">{plotOf(p)}</Field>
                <Field label="Size">{p.plotSize && p.plotSize !== "NA" ? `${p.plotSize} katha` : "—"}</Field>
                <Field label="Owners">{p.numberOfOwners}</Field>
                <Field label="Ownership proof">{PROOF[p.ownershipProofType] || p.ownershipProofType}</Field>
              </Group>

              <Group title="Identity" divided>
                <Field label="National ID" mono>
                  {p.nidNumber && p.nidNumber !== "NA" ? p.nidNumber : "—"}
                </Field>
                <Field label="Occupation">{p.occupation || "—"}</Field>
                {p.membershipType === "ASSOCIATE" && (
                  <Field label="Plot owner">
                    {p.relationToOwner || "Relative"} of {p.ownerPnsId || "—"}
                  </Field>
                )}
                <Field label="Agreed to data use">{p.agreeDataUse ? "Yes" : "No"}</Field>
              </Group>
            </Box>
            )}

            {tab === "payments" && (
              <Group>
                <PaymentHistory data={payments} />
                {can("accounting.view") && (
                  <Box sx={{ mt: 0.5, px: 1.5, py: 1.25, borderRadius: 2, bgcolor: "action.hover", fontSize: 13.5 }}>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 700, mb: 0.25 }}>
                      In the accounts
                    </Typography>
                    {fees && fees.vouchers.length > 0 ? (
                      <Stack spacing={0.25}>
                        {fees.vouchers.map(v => (
                          <Box key={v.id}>
                            <Link href={`/dashboard/accounting/vouchers/${v.id}`}>{v.voucherNo}</Link>, {money(v.amount)} into {v.accountName} on {formatDate(v.date)}
                            {v.status === "VOID" ? " (void)" : ""}
                          </Box>
                        ))}
                      </Stack>
                    ) : (
                      <Stack direction="row" spacing={1.5} alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap>
                        <Box component="span" sx={{ color: "text.secondary" }}>
                          {p.paymentStatus !== "PAID" ? "Nothing yet. The fee is added once it is paid." : "The fee is paid, but not in the accounts yet."}
                        </Box>
                        {p.paymentStatus === "PAID" && can("accounting.entry") && (
                          <Button
                            size="small"
                            variant="outlined"
                            component={Link}
                            href={`/dashboard/accounting/vouchers?new=INCOME&memberId=${p.id}&amount=${p.membershipFee}&party=${encodeURIComponent(p.ownerNameEnglish)}&ref=${encodeURIComponent(p.paymentTranId || p.bkashTransactionId || p.bankAccountNumberFrom || "")}`}
                          >
                            Record fee
                          </Button>
                        )}
                      </Stack>
                    )}
                  </Box>
                )}
              </Group>
            )}

            {tab === "documents" && (
              <Group>
                {(
                  [
                    ["photo", "Photo", p.ownerPhoto],
                    ["proof", PROOF[p.ownershipProofType] || "Ownership proof", p.ownershipProofFile],
                    ["nid", "NID card", p.nidFile],
                    ["noc", "NOC", p.nocFile],
                  ] as Array<[MemberDocumentKind, string, string | null]>
                ).map(([kind, label, url]) => (
                  <DocRow
                    key={kind}
                    label={label}
                    url={url}
                    busy={uploading === kind}
                    accept={kind === "photo" ? "image/*" : "image/*,application/pdf"}
                    onUpload={can("members.manage") ? f => uploadDoc(kind, f) : undefined}
                  />
                ))}
                {/* Receipts existed only for manual payments. */}
                {(p.paymentReceipt || p.paymentMethod !== "ONLINE") && <DocRow label="Payment receipt" url={p.paymentReceipt} />}
              </Group>
            )}
          </Box>
        </Card>
      )}
    </PageGate>
  );
}

const linkSx = { color: "primary.main", fontWeight: 600, fontSize: 14, textDecoration: "none", "&:hover": { textDecoration: "underline" } } as const;

/** Ring colour around the photo, by status. */
const STATUS_COLOR: Record<MemberUiStatus, string> = { pending: "#F4A62A", active: "#1E8E5A", inactive: "#D23B3B" };

/** Imported rows store "NA" for unknown plot parts. */
function plotOf(m: Member): string {
  const part = (label: string, v: string) => (v && v !== "NA" ? `${label} ${v}` : "");
  return [part("Sector", m.sectorNumber), part("Road", m.roadNumber), part("Plot", m.plotNumber)].filter(Boolean).join(", ") || "—";
}

/** One cell of the summary strip under the header. */
function Fact({ label, value, note, noteColor }: { label: string; value: React.ReactNode; note?: string; noteColor?: string }) {
  return (
    <Box sx={{ px: { xs: 2, md: 3 }, py: 1.75, minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.25 }}>
        {label}
      </Typography>
      <Typography component="div" sx={{ fontWeight: 750, fontSize: 15, lineHeight: 1.35, wordBreak: "break-word" }}>
        {value}
      </Typography>
      {note && (
        <Typography variant="caption" sx={{ fontWeight: 700, color: noteColor || "text.secondary" }}>
          {note}
        </Typography>
      )}
    </Box>
  );
}

/** A titled group of facts inside one of the two columns. */
function Group({ title, divided, children }: { title?: string; divided?: boolean; children: React.ReactNode }) {
  return (
    <Box sx={{ px: { xs: 2, md: 3 }, py: { xs: 2, md: 2.5 }, ...(divided && { borderTop: 1, borderColor: "divider" }) }}>
      {title && <Typography sx={{ fontSize: 12, fontWeight: 800, letterSpacing: ".08em", textTransform: "uppercase", color: "text.secondary", mb: 1.25 }}>{title}</Typography>}
      <Stack spacing={1.1}>{children}</Stack>
    </Box>
  );
}

function Field({ label, mono, children }: { label: string; mono?: boolean; children: React.ReactNode }) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "150px 1fr" }, columnGap: 2, rowGap: 0.1, alignItems: "baseline" }}>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography component="div" variant="body2" sx={{ fontWeight: 600, wordBreak: "break-word", ...(mono && { fontVariantNumeric: "tabular-nums", letterSpacing: ".02em" }) }}>
        {children}
      </Typography>
    </Box>
  );
}

function DocRow({
  label,
  url,
  onUpload,
  busy,
  accept = "image/*,application/pdf",
}: {
  label: string;
  url?: string | null;
  onUpload?: (file: File) => void;
  busy?: boolean;
  accept?: string;
}) {
  // Personal documents come through /api/files/… (no extension): try them as an image, fall back to an icon.
  const [broken, setBroken] = React.useState(false);
  const isImage = url && !broken && (/\.(png|jpe?g|webp|gif)(\?|$)/i.test(url) || url.startsWith("/api/files/"));
  return (
    <Stack direction="row" spacing={1.5} alignItems="center">
      <Box sx={{ width: 40, height: 40, borderRadius: 2, overflow: "hidden", bgcolor: "action.hover", display: "grid", placeItems: "center", flexShrink: 0 }}>
        {isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" onError={() => setBroken(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <DescriptionRounded fontSize="small" color="action" />
        )}
      </Box>
      <Typography variant="body2" sx={{ flex: 1, fontWeight: 600 }}>
        {label}
      </Typography>
      {url ? (
        <Button size="small" endIcon={<OpenInNewRounded fontSize="small" />} component="a" href={url} target="_blank" rel="noreferrer">
          Open
        </Button>
      ) : (
        <Typography variant="body2" color="text.secondary">
          Not uploaded
        </Typography>
      )}
      {onUpload && (
        <Button size="small" variant="outlined" component="label" disabled={busy} sx={{ flexShrink: 0 }}>
          {busy ? <CircularProgress size={16} /> : url ? "Replace" : "Upload"}
          <input
            hidden
            type="file"
            accept={accept}
            onChange={e => {
              const f = e.target.files?.[0];
              e.currentTarget.value = "";
              if (f) onUpload(f);
            }}
          />
        </Button>
      )}
    </Stack>
  );
}
