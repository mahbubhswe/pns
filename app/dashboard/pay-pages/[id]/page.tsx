"use client";

// Dashboard → Payment pages → one page: build it (Settings) and see who paid (Payments).
import React, { useEffect, useState } from "react";
import useSWR from "swr";
import { useParams, useRouter } from "next/navigation";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Snackbar,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import SaveIcon from "@mui/icons-material/Save";
import AddRounded from "@mui/icons-material/AddRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import BadgeRounded from "@mui/icons-material/BadgeRounded";
import HowToRegRounded from "@mui/icons-material/HowToRegRounded";
import AutorenewRounded from "@mui/icons-material/AutorenewRounded";
import Link from "next/link";
import Swal from "sweetalert2";
import PageGate from "@/components/dashboard/PageGate";
import { Grid, PageHeader, SectionCard, StatCard } from "@/components/dashboard/ui";
import ImageUploadButton from "@/components/dashboard/settings/ImageUploadButton";
import PayPageReport from "@/components/paypage/PayPageReport";
import { apiDelete, apiGet, apiPost, apiPut, errorMessage } from "@/lib/api";
import { formatDate, money } from "@/lib/format";
import { PAY_FIELD_TYPES, PAY_FIELD_TYPE_LABELS, PAY_PAGE_LIMITS, slugify, type PayFieldType } from "@/lib/shared/paypage";
import { PAYMENT_STATUS_LABELS } from "@/lib/shared/membership";
import type { CardTemplatesResponse, CheckinResponse, ReissueCardResponse, PagePaymentDto, PagePaymentsResponse, PayPageDto, PayPageResponse, PayPagesResponse } from "@/types/api";

type OptionRow = { id: string; label: string; amount: string };
type FieldRow = { id: string; label: string; type: PayFieldType; required: boolean; choices: string };
type Form = {
  title: string;
  slug: string;
  coverImage: string;
  description: string;
  options: OptionRow[];
  fields: FieldRow[];
  allowQuantity: boolean;
  membersOnly: boolean;
  isOpen: boolean;
  closesAt: string;
  maxQuantity: string;
  thankYou: string;
  category: string;
  eventDate: string;
  venue: string;
  cardTemplateId: number | "";
};

const newId = () => Math.random().toString(36).slice(2, 10);
const EMPTY: Form = {
  title: "",
  slug: "",
  coverImage: "",
  description: "",
  options: [{ id: newId(), label: "Per person", amount: "" }],
  fields: [],
  allowQuantity: true,
  membersOnly: false,
  isOpen: true,
  closesAt: "",
  maxQuantity: "",
  thankYou: "Thank you! We look forward to seeing you.",
  category: "",
  eventDate: "",
  venue: "",
  cardTemplateId: "",
};

/** ISO → value for <input type="datetime-local"> in the browser's time zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toForm(p: PayPageDto): Form {
  return {
    title: p.title,
    slug: p.slug,
    coverImage: p.coverImage ?? "",
    description: p.description,
    options: p.options.map(o => ({ id: o.id, label: o.label, amount: String(o.amount) })),
    fields: p.fields.map(f => ({ id: f.id, label: f.label, type: f.type, required: f.required, choices: f.choices.join(", ") })),
    allowQuantity: p.allowQuantity,
    membersOnly: p.membersOnly,
    isOpen: p.isOpen,
    closesAt: toLocalInput(p.closesAt),
    maxQuantity: p.maxQuantity === null ? "" : String(p.maxQuantity),
    thankYou: p.thankYou,
    category: p.category,
    eventDate: toLocalInput(p.eventDate),
    venue: p.venue,
    cardTemplateId: p.cardTemplateId ?? "",
  };
}

function toBody(f: Form) {
  return {
    title: f.title,
    slug: f.slug,
    coverImage: f.coverImage,
    description: f.description,
    options: f.options.map(o => ({ id: o.id, label: o.label, amount: Number(o.amount || 0) })),
    fields: f.fields.map(x => ({
      id: x.id,
      label: x.label,
      type: x.type,
      required: x.required,
      choices: x.type === "select" ? x.choices.split(",").map(c => c.trim()).filter(Boolean) : [],
    })),
    allowQuantity: f.allowQuantity,
    membersOnly: f.membersOnly,
    isOpen: f.isOpen,
    closesAt: f.closesAt ? new Date(f.closesAt).toISOString() : "",
    maxQuantity: f.maxQuantity,
    thankYou: f.thankYou,
    category: f.category,
    eventDate: f.eventDate ? new Date(f.eventDate).toISOString() : "",
    venue: f.venue,
    cardTemplateId: f.cardTemplateId,
  };
}

const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

function downloadCsv(page: PayPageDto, payments: PagePaymentDto[]) {
  const questions = page.fields.map(f => f.label);
  const head = ["Reference", "Name", "Phone", "Email", "Items", "Quantity", "Amount (BDT)", "Status", "Paid with", "Paid on", "Submitted", "Arrived", ...questions];
  const rows = payments.map(p => [
    p.ref,
    p.name,
    p.phone,
    p.email ?? "",
    p.items.map(i => `${i.label} x ${i.qty}`).join("; "),
    p.quantity,
    p.amount,
    PAYMENT_STATUS_LABELS[p.status],
    p.channel ?? "",
    p.paidAt ? new Date(p.paidAt).toLocaleString() : "",
    new Date(p.createdAt).toLocaleString(),
    p.checkedInAt ? new Date(p.checkedInAt).toLocaleString() : "",
    ...questions.map(q => p.answers.find(a => a.label === q)?.value ?? ""),
  ]);
  // BOM so Excel opens Bangla text correctly.
  const csv = "﻿" + [head, ...rows].map(r => r.map(csvCell).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `${page.slug}-payments.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function PayPageEditor() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const { data, error, isLoading, mutate } = useSWR<PagePaymentsResponse>(isNew ? null : `/api/admin/pay-pages/${id}/payments`, apiGet);
  const [form, setForm] = useState<Form>(EMPTY);
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [tab, setTab] = useState(0);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; msg: string; sev: "success" | "error" }>({ open: false, msg: "", sev: "success" });
  const page = data?.page;
  const payments = data?.payments ?? [];
  // For the category suggestions and the card choice.
  const { data: allPages } = useSWR<PayPagesResponse>("/api/admin/pay-pages", apiGet);
  const { data: cards } = useSWR<CardTemplatesResponse>("/api/admin/card-templates", apiGet);
  const categories = Array.from(new Set((allPages?.pages ?? []).map(p => p.category).filter(Boolean))).sort();
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const q = query.trim().toLowerCase();
  const shownPayments = q ? payments.filter(p => [p.ref, p.name, p.phone, p.email ?? ""].some(v => v.toLowerCase().includes(q))) : payments;
  const paidCount = payments.filter(p => p.status === "PAID").length;
  const arrivedCount = payments.filter(p => p.checkedInAt).length;

  /** A new card link and QR code for someone whose card was shared or lost. */
  async function reissue(p: PagePaymentDto) {
    if (!p.cardToken) return;
    const ok = await Swal.fire({
      title: `New card for ${p.name}?`,
      text: "The card they have now stops working at once, everywhere it was saved or shared. Send them the new link afterwards.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Yes, replace the card",
      confirmButtonColor: "#0F6E56",
    });
    if (!ok.isConfirmed) return;
    try {
      const res = await apiPost<ReissueCardResponse>(`/api/admin/checkin/${p.cardToken}/reissue`, {});
      await mutate();
      const url = `${origin}/card/${res.cardToken}`;
      const copied = await navigator.clipboard?.writeText(url).then(() => true, () => false);
      await Swal.fire({ icon: "success", title: "New card ready", text: `${copied ? "The new link is copied. " : ""}Send it to ${p.name}.`, input: "text", inputValue: url, inputAttributes: { readonly: "true" } });
    } catch (err) {
      setToast({ open: true, msg: errorMessage(err, "Could not replace the card"), sev: "error" });
    }
  }

  /** Check someone in (or undo it) from the list, for a gate without a phone to scan with. */
  async function setArrived(p: PagePaymentDto, arrived: boolean) {
    if (!p.cardToken) return;
    setBusyId(p.id);
    try {
      const url = `/api/admin/checkin/${p.cardToken}`;
      const res = arrived ? await apiPost<CheckinResponse>(url, {}) : await apiDelete<CheckinResponse>(url);
      await mutate();
      if (arrived && res.already) setToast({ open: true, msg: `${p.name} was already checked in`, sev: "error" });
    } catch (err) {
      setToast({ open: true, msg: errorMessage(err, "Could not update the check-in"), sev: "error" });
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    if (page) setForm(toForm(page));
  }, [page]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm(f => ({ ...f, [key]: value }));
  const fail = (msg: string) => setToast({ open: true, msg, sev: "error" });
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const link = `${origin}/pay/${form.slug}`;

  async function save() {
    setSaving(true);
    try {
      if (isNew) {
        const res = await apiPost<PayPageResponse>("/api/admin/pay-pages", toBody(form));
        router.replace(`/dashboard/pay-pages/${res.page.id}`);
      } else {
        await apiPut<PayPageResponse>(`/api/admin/pay-pages/${id}`, toBody(form));
        await mutate();
      }
      setToast({ open: true, msg: "Payment page saved", sev: "success" });
    } catch (err) {
      fail(errorMessage(err, "Could not save the page"));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    const ok = await Swal.fire({ title: "Delete this payment page?", text: "This cannot be undone.", icon: "warning", showCancelButton: true, confirmButtonText: "Yes, delete", confirmButtonColor: "#D23B3B" });
    if (!ok.isConfirmed) return;
    try {
      await apiDelete(`/api/admin/pay-pages/${id}`);
      router.push("/dashboard/pay-pages");
    } catch (err) {
      fail(errorMessage(err, "Could not delete the page"));
    }
  }

  const title = isNew ? "New payment page" : page?.title || "Payment page";

  return (
    <PageGate title={title} permission="paypages.manage">
      <PageHeader
        crumbs={[{ label: "Payment pages", href: "/dashboard/pay-pages" }, { label: title }]}
        title={title}
        subtitle={isNew ? "Set what people pay for and what you need to know from them. You can change everything later." : undefined}
        actions={
          <Stack direction="row" spacing={1}>
            {!isNew && (
              <Button component="a" href={`/pay/${form.slug}`} target="_blank" rel="noreferrer" variant="outlined" endIcon={<OpenInNewRounded />}>
                View page
              </Button>
            )}
            <Button variant="contained" startIcon={<SaveIcon />} onClick={save} disabled={saving || isLoading}>
              {saving ? "Saving…" : isNew ? "Create page" : "Save"}
            </Button>
          </Stack>
        }
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorMessage(error, "Could not load this page")}
        </Alert>
      )}

      {!isNew && page && (
        <>
          <Grid min={200} fit sx={{ mb: 2.5 }}>
            <StatCard label="Collected" value={money(page.stats.paidAmount, { decimals: false })} tone="success" />
            <StatCard label="Payments" value={page.stats.paidCount} tone="primary" />
            <StatCard label="People / items paid for" value={`${page.stats.paidQuantity}${page.maxQuantity !== null ? ` / ${page.maxQuantity}` : ""}`} tone="info" />
          </Grid>
          <Alert
            severity="info"
            sx={{ mb: 2 }}
            action={
              <Tooltip title="Copy link">
                <IconButton size="small" color="inherit" aria-label="Copy link" onClick={() => navigator.clipboard?.writeText(link).then(() => setToast({ open: true, msg: "Link copied", sev: "success" }))}>
                  <ContentCopyRounded fontSize="small" />
                </IconButton>
              </Tooltip>
            }
          >
            Share this link, or put <b>/pay/{form.slug}</b> in the home-page advertisement&apos;s &quot;Link when clicked&quot;: <b>{link}</b>
          </Alert>
          <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
            <Tab label="Settings" />
            <Tab label={`Payments (${payments.length})`} />
            <Tab label="Report" />
          </Tabs>
        </>
      )}

      {isLoading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
          <CircularProgress />
        </Box>
      ) : tab === 0 || isNew ? (
        <Stack spacing={2.5}>
          <SectionCard title="The page" subtitle="What visitors see at the top">
            <Stack spacing={2}>
              <TextField
                label="Title"
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value, slug: slugTouched ? f.slug : slugify(e.target.value) }))}
                required
                fullWidth
                placeholder="Milonmela 2027"
              />
              <TextField
                label="Link name"
                value={form.slug}
                onChange={e => {
                  setSlugTouched(true);
                  set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
                }}
                required
                fullWidth
                helperText={`The page's address: ${link || "/pay/…"} — small letters, numbers and dashes.`}
              />
              <TextField
                label="Cover photo (optional)"
                value={form.coverImage}
                onChange={e => set("coverImage", e.target.value)}
                fullWidth
                InputProps={{ endAdornment: <ImageUploadButton onUploaded={url => set("coverImage", url)} onError={fail} /> }}
              />
              <TextField label="Details" value={form.description} onChange={e => set("description", e.target.value)} fullWidth multiline minRows={4} placeholder="Date, place, programme, who to contact…" />
            </Stack>
          </SectionCard>

          <SectionCard
            title="What people pay for"
            subtitle="One or more options with a price in BDT, e.g. Adult 1500, Child 800"
            action={
              <Button size="small" startIcon={<AddRounded />} disabled={form.options.length >= PAY_PAGE_LIMITS.options} onClick={() => set("options", [...form.options, { id: newId(), label: "", amount: "" }])}>
                Add option
              </Button>
            }
          >
            <Stack spacing={1.5}>
              {form.options.map((o, i) => (
                <Stack key={o.id} direction="row" spacing={1.5} alignItems="flex-start">
                  <TextField label="Name" value={o.label} onChange={e => set("options", form.options.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} fullWidth size="small" />
                  <TextField
                    label="Price (BDT)"
                    type="number"
                    value={o.amount}
                    onChange={e => set("options", form.options.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
                    size="small"
                    sx={{ width: 170, flexShrink: 0 }}
                  />
                  <IconButton aria-label="Remove option" disabled={form.options.length <= 1} onClick={() => set("options", form.options.filter((_, j) => j !== i))}>
                    <DeleteOutlineRounded />
                  </IconButton>
                </Stack>
              ))}
              <FormControlLabel
                control={<Switch checked={form.allowQuantity} onChange={e => set("allowQuantity", e.target.checked)} />}
                label="Let people choose how many (e.g. 2 adults + 1 child). Off: they pick exactly one option."
              />
            </Stack>
          </SectionCard>

          <SectionCard
            title="Questions on the form"
            subtitle="Name, phone and email are always asked. Add anything else you need."
            action={
              <Button size="small" startIcon={<AddRounded />} disabled={form.fields.length >= PAY_PAGE_LIMITS.fields} onClick={() => set("fields", [...form.fields, { id: newId(), label: "", type: "text", required: false, choices: "" }])}>
                Add question
              </Button>
            }
          >
            {form.fields.length === 0 ? (
              <Typography color="text.secondary">No extra questions. For example: &quot;PNS ID&quot;, &quot;Plot number&quot;, &quot;T-shirt size&quot;.</Typography>
            ) : (
              <Stack spacing={2} divider={<Divider flexItem />}>
                {form.fields.map((f, i) => {
                  const patch = (p: Partial<FieldRow>) => set("fields", form.fields.map((x, j) => (j === i ? { ...x, ...p } : x)));
                  return (
                    <Stack key={f.id} spacing={1.5}>
                      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
                        <TextField label="Question" value={f.label} onChange={e => patch({ label: e.target.value })} fullWidth size="small" />
                        <TextField select label="Answer type" value={f.type} onChange={e => patch({ type: e.target.value as PayFieldType })} size="small" sx={{ minWidth: 210 }}>
                          {PAY_FIELD_TYPES.map(t => (
                            <MenuItem key={t} value={t}>
                              {PAY_FIELD_TYPE_LABELS[t]}
                            </MenuItem>
                          ))}
                        </TextField>
                        <FormControlLabel control={<Switch checked={f.required} onChange={e => patch({ required: e.target.checked })} />} label="Required" sx={{ flexShrink: 0 }} />
                        <IconButton aria-label="Remove question" onClick={() => set("fields", form.fields.filter((_, j) => j !== i))}>
                          <DeleteOutlineRounded />
                        </IconButton>
                      </Stack>
                      {f.type === "select" && (
                        <TextField label="Choices (separate with commas)" value={f.choices} onChange={e => patch({ choices: e.target.value })} fullWidth size="small" placeholder="S, M, L, XL" />
                      )}
                    </Stack>
                  );
                })}
              </Stack>
            )}
          </SectionCard>

          <SectionCard title="Event and card" subtitle="For reports, and for the card people download after paying. Leave empty for dues or donations.">
            <Stack spacing={2}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <Autocomplete
                  freeSolo
                  fullWidth
                  options={categories}
                  value={form.category}
                  onInputChange={(_, v) => set("category", v)}
                  renderInput={params => <TextField {...params} label="Category" placeholder="Picnic" helperText="Pick one you used before, or type a new one. Reports group pages by it, and the accounts record this page's payments under it." />}
                />
                <TextField
                  select
                  label="Card people get"
                  value={form.cardTemplateId}
                  onChange={e => set("cardTemplateId", e.target.value === "" ? "" : Number(e.target.value))}
                  fullWidth
                  helperText={
                    <>
                      Design cards in{" "}
                      <Link href="/dashboard/card-templates" target="_blank">
                        Card templates
                      </Link>
                      .
                    </>
                  }
                >
                  <MenuItem value="">No card</MenuItem>
                  {(cards?.templates ?? []).map(t => (
                    <MenuItem key={t.id} value={t.id}>
                      {t.name}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField label="Event date & time" type="datetime-local" value={form.eventDate} onChange={e => set("eventDate", e.target.value)} fullWidth InputLabelProps={{ shrink: true }} helperText="Printed on the card." />
                <TextField label="Venue" value={form.venue} onChange={e => set("venue", e.target.value)} fullWidth placeholder="Purbachal Club Ground" helperText="Printed on the card." />
              </Stack>
            </Stack>
          </SectionCard>

          <SectionCard title="Who and when">
            <Stack spacing={2}>
              <FormControlLabel control={<Switch checked={form.isOpen} onChange={e => set("isOpen", e.target.checked)} />} label="Taking payments (switch off to close the page)" />
              <FormControlLabel control={<Switch checked={form.membersOnly} onChange={e => set("membersOnly", e.target.checked)} />} label="Members only (visitors must log in to pay)" />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField
                  label="Last date & time (optional)"
                  type="datetime-local"
                  value={form.closesAt}
                  onChange={e => set("closesAt", e.target.value)}
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                  helperText="After this the page closes by itself."
                />
                <TextField label="Limit (optional)" type="number" value={form.maxQuantity} onChange={e => set("maxQuantity", e.target.value)} fullWidth helperText="Most people/items that can be paid for in total. Empty = no limit." />
              </Stack>
              <TextField label="Thank-you message" value={form.thankYou} onChange={e => set("thankYou", e.target.value)} fullWidth multiline minRows={2} helperText="Shown after a successful payment and in the receipt email." />
            </Stack>
          </SectionCard>

          <Stack direction="row" spacing={1.5} justifyContent="space-between">
            <Button variant="contained" size="large" startIcon={<SaveIcon />} onClick={save} disabled={saving}>
              {saving ? "Saving…" : isNew ? "Create page" : "Save page"}
            </Button>
            {!isNew && (
              <Button color="error" startIcon={<DeleteOutlineRounded />} onClick={remove}>
                Delete page
              </Button>
            )}
          </Stack>
        </Stack>
      ) : tab === 2 && page ? (
        <PayPageReport page={page} payments={payments} />
      ) : (
        <Card>
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems={{ md: "center" }} justifyContent="space-between" sx={{ p: 2 }}>
            <Box>
              <Typography sx={{ fontWeight: 800 }}>Everyone who submitted this page</Typography>
              <Typography variant="body2" color="text.secondary">
                {paidCount} paid, {arrivedCount} checked in
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <TextField
                size="small"
                placeholder="Search name, phone, reference"
                value={query}
                onChange={e => setQuery(e.target.value)}
                inputProps={{ "aria-label": "Search payments" }}
                InputProps={{ startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> }}
                sx={{ width: { xs: "100%", md: 280 } }}
              />
              <Button size="small" startIcon={<DownloadRounded />} disabled={!page || payments.length === 0} onClick={() => page && downloadCsv(page, payments)} sx={{ flexShrink: 0 }}>
                Excel
              </Button>
              {page?.cardTemplateId != null && (
                <Tooltip title="Open this on the tablet at the entrance: it scans cards and lets people in by itself">
                  <Button size="small" variant="outlined" component="a" href={`/gate/${id}`} target="_blank" rel="noreferrer" startIcon={<HowToRegRounded />} sx={{ flexShrink: 0 }}>
                    Gate screen
                  </Button>
                </Tooltip>
              )}
            </Stack>
          </Stack>
          {payments.length === 0 ? (
            <Typography color="text.secondary" sx={{ p: 3, pt: 0 }}>
              No one has paid yet.
            </Typography>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Reference</TableCell>
                    <TableCell>Name</TableCell>
                    <TableCell>Phone</TableCell>
                    <TableCell>Paid for</TableCell>
                    <TableCell align="right">Amount</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell>Answers</TableCell>
                    <TableCell align="right">At the gate</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {shownPayments.map(p => (
                    <TableRow key={p.id} hover>
                      <TableCell sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{p.ref}</TableCell>
                      <TableCell>
                        {p.name}
                        {p.email && (
                          <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                            {p.email}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>{p.phone}</TableCell>
                      <TableCell>{p.items.map(i => `${i.label} × ${i.qty}`).join(", ")}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                        {money(p.amount, { decimals: false })}
                      </TableCell>
                      <TableCell>
                        <Chip size="small" color={p.status === "PAID" ? "success" : p.status === "FAILED" ? "error" : "default"} label={PAYMENT_STATUS_LABELS[p.status]} />
                      </TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>{formatDate(p.paidAt ?? p.createdAt)}</TableCell>
                      <TableCell>
                        {p.answers.map(a => (
                          <Typography key={a.label} variant="caption" sx={{ display: "block" }}>
                            <b>{a.label}:</b> {a.value}
                          </Typography>
                        ))}
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                        {p.status === "PAID" && (
                          <Stack direction="row" spacing={0.5} justifyContent="flex-end" alignItems="center">
                            {p.cardUrl && (
                              <Tooltip title="Open their card">
                                <IconButton size="small" component="a" href={p.cardUrl} target="_blank" rel="noreferrer" aria-label={`Open the card of ${p.name}`}>
                                  <BadgeRounded fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            )}
                            {p.cardUrl && (
                              <Tooltip title="Replace the card (if it was shared or lost)">
                                <IconButton size="small" onClick={() => reissue(p)} aria-label={`Replace the card of ${p.name}`}>
                                  <AutorenewRounded fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            )}
                            {p.checkedInAt ? (
                              <Tooltip title={`Arrived ${new Date(p.checkedInAt).toLocaleString()}. Click to undo.`}>
                                <Chip size="small" color="success" icon={<HowToRegRounded />} label="Arrived" onClick={() => setArrived(p, false)} disabled={busyId === p.id} />
                              </Tooltip>
                            ) : (
                              <Button size="small" variant="outlined" onClick={() => setArrived(p, true)} disabled={busyId === p.id || !p.cardToken}>
                                Check in
                              </Button>
                            )}
                          </Stack>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Card>
      )}

      <Snackbar open={toast.open} autoHideDuration={3500} onClose={() => setToast(t => ({ ...t, open: false }))} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        <Alert severity={toast.sev} variant="filled" onClose={() => setToast(t => ({ ...t, open: false }))}>
          {toast.msg}
        </Alert>
      </Snackbar>
    </PageGate>
  );
}
