"use client";

// Dashboard → Members: everyone who applied or was imported.
// One surface: a segmented filter and search on top, then a plain list
// of people. Export / import live in the "More" menu.
import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Avatar,
  Box,
  Button,
  ButtonBase,
  Card,
  Checkbox,
  Chip,
  Divider,
  IconButton,
  InputAdornment,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Popover,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import DescriptionRounded from "@mui/icons-material/DescriptionRounded";
import LoginRounded from "@mui/icons-material/LoginRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import MoreHorizRounded from "@mui/icons-material/MoreHorizRounded";
import EventRounded from "@mui/icons-material/EventRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import PersonSearchRounded from "@mui/icons-material/PersonSearchRounded";
import ChecklistRounded from "@mui/icons-material/ChecklistRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import SortByAlphaRounded from "@mui/icons-material/SortByAlphaRounded";
import ScheduleRounded from "@mui/icons-material/ScheduleRounded";
import { EmptyState, PageHeader, StatusChip } from "@/components/dashboard/ui";
import { ListScroll } from "@/components/dashboard/list";
import { useAdmin } from "@/lib/useAdmin";
import { loginAsMember } from "@/lib/impersonate";
import { initials, photoSrc } from "@/lib/format";
import type { Dayjs } from "dayjs";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import PageGate from "@/components/dashboard/PageGate";
import { apiPostForm, errorMessage, getJSON, postJSON } from "@/lib/api";
import { shrinkImage } from "@/components/register/shrink";
import { MEMBER_DOCUMENTS, normalizePnsId, type MemberDocumentKind } from "@/lib/shared/membership";
import PhotoLibraryRounded from "@mui/icons-material/PhotoLibraryRounded";
import Swal from "sweetalert2";
import { useXlsx } from "@/lib/useXlsx";
import dayjs from "dayjs";
import type { DeleteMembersResponse, ImportMembersResponse, MemberDto as Member, MembersListResponse as MembersResp } from "@/types/api";

/** Columns of the member import template, in order. */
const IMPORT_COLUMNS: Array<{ key: string; header: string; example: string; aliases: string[] }> = [
  { key: "pnsId", header: "PNS ID", example: "P00001", aliases: ["pnsid", "memberid", "membershipid", "id"] },
  // Associates: the plot owner's PNS ID ("sl" in the society's own sheet).
  { key: "ownerPnsId", header: "Owner PNS ID", example: "", aliases: ["ownerpnsid", "plotownerpnsid", "sl"] },
  { key: "name", header: "Name", example: "Md. Abdur Rahman", aliases: ["name", "nameenglish", "ownername", "membername"] },
  { key: "nameBangla", header: "Name (Bangla)", example: "মো. আব্দুর রহমান", aliases: ["namebangla", "banglaname", "ownernamebangla"] },
  { key: "phone", header: "Phone", example: "01711000000", aliases: ["phone", "mobile", "contact", "contactnumber"] },
  { key: "email", header: "Email", example: "rahman@example.com", aliases: ["email", "emailaddress"] },
  { key: "nid", header: "NID", example: "1234567890", aliases: ["nid", "nidnumber", "nationalid"] },
  { key: "occupation", header: "Current Occupation (Last position held if retired)", example: "Engineer", aliases: ["occupation", "currentoccupation", "profession", "currentoccupationlastpositionheldifretired"] },
  { key: "sector", header: "Sector", example: "5", aliases: ["sector", "sectornumber"] },
  { key: "road", header: "Road", example: "12", aliases: ["road", "roadnumber"] },
  { key: "plot", header: "Plot", example: "34", aliases: ["plot", "plotnumber", "plotno"] },
  { key: "plotSize", header: "Plot Size (Katha)", example: "5", aliases: ["plotsize", "plotsizekatha", "size", "katha"] },
  { key: "numberOfOwners", header: "Number of Owners", example: "1", aliases: ["numberofowners", "owners", "noofowners", "ownercount"] },
  { key: "address", header: "Address", example: "House 1, Road 2, Dhaka", aliases: ["address", "presentaddress"] },
  { key: "membershipType", header: "Type", example: "General", aliases: ["type", "membershiptype"] },
  { key: "status", header: "Status", example: "active", aliases: ["status"] },
  { key: "joinedAt", header: "Joined", example: "2020-01-15", aliases: ["joined", "joinedat", "joindate", "date"] },
  // Documents: the file's name; the files themselves are picked together with the sheet.
  { key: "proofFile", header: "Ownership Proof File", example: "P00001-proof.pdf", aliases: ["ownershipprooffile", "prooffile", "ownershipproof", "proof"] },
  { key: "photoFile", header: "Owner Photo", example: "P00001-photo.jpg", aliases: ["ownerphoto", "photo", "photofile", "picture"] },
  { key: "nidFile", header: "Owner NID", example: "P00001-nid.jpg", aliases: ["ownernid", "nidfile", "nidphoto", "nidcard", "nidcopy"] },
  { key: "nocFile", header: "Owner NOC", example: "", aliases: ["ownernoc", "noc", "nocfile"] },
];

/** Template columns that name a document, and which document each one is. */
const DOC_COLUMNS: Array<{ key: string; kind: MemberDocumentKind }> = [
  { key: "proofFile", kind: "proof" },
  { key: "photoFile", kind: "photo" },
  { key: "nidFile", kind: "nid" },
  { key: "nocFile", kind: "noc" },
];
/** A document cell that holds a link (Google Drive) rather than a file name. */
const isLink = (v: string) => /^https?:\/\//i.test(v.trim());
/** How many Drive downloads run at once. */
const LINK_WORKERS = 4;
const SHEET = /\.(xlsx|xls|csv)$/i;
/** "/uploads/x/NID.jpg" or "C:\\docs\\NID.jpg" → "nid.jpg". */
const baseName = (v: string) => v.trim().split(/[\\/]/).pop()!.toLowerCase();
const stem = (v: string) => v.replace(/\.[^.]+$/, "");

/** Map a spreadsheet row with flexible headers ("PNS ID", "pns_id", "Mobile"…) to import fields. */
function normalizeImportRow(raw: Record<string, unknown>): Record<string, string> {
  const byAlias = new Map<string, unknown>();
  for (const [k, v] of Object.entries(raw)) byAlias.set(k.toLowerCase().replace(/[^a-z0-9]/g, ""), v);
  const out: Record<string, string> = {};
  for (const c of IMPORT_COLUMNS) {
    const hit = [c.key.toLowerCase(), ...c.aliases].find(a => byAlias.has(a));
    out[c.key] = hit ? String(byAlias.get(hit) ?? "").trim() : "";
  }
  return out;
}

/** Download an Excel-compatible CSV template (UTF-8 BOM so Bangla shows correctly). */
function downloadImportTemplate() {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const csv = [IMPORT_COLUMNS.map(c => q(c.header)).join(","), IMPORT_COLUMNS.map(c => q(c.example)).join(",")].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "pns-member-import-template.csv";
  a.click();
  URL.revokeObjectURL(url);
}

const CSV_FIELDS: Array<{ key: keyof Member; label: string }> = [
  { key: "id", label: "ID" },
  { key: "pnsId", label: "PNS ID" },
  { key: "applicationRef", label: "Reference No" },
  { key: "membershipType", label: "Membership Type" },
  { key: "relationToOwner", label: "Relation with Owner" },
  { key: "ownerPnsId", label: "Owner PNS ID" },
  { key: "ownerNameEnglish", label: "Name (English)" },
  { key: "ownerNameBangla", label: "Name (Bangla)" },
  { key: "email", label: "Email" },
  { key: "contactNumber", label: "Contact" },
  { key: "sectorNumber", label: "Sector" },
  { key: "roadNumber", label: "Road" },
  { key: "plotNumber", label: "Plot" },
  { key: "plotSize", label: "Plot Size" },
  { key: "ownershipProofType", label: "Ownership Proof Type" },
  { key: "ownershipProofFile", label: "Ownership Proof File" },
  { key: "ownerPhoto", label: "Owner Photo" },
  { key: "nidFile", label: "Owner NID" },
  { key: "nocFile", label: "Owner NOC" },
  { key: "numberOfOwners", label: "Number of Owners" },
  { key: "occupation", label: "Current Occupation" },
  { key: "paymentMethod", label: "Payment Method" },
  { key: "bkashTransactionId", label: "bKash Txn ID" },
  { key: "bkashAccountNumber", label: "bKash Account" },
  { key: "bankAccountNumberFrom", label: "Bank Account (Sender)" },
  { key: "paymentReceipt", label: "Payment Receipt" },
  { key: "membershipFee", label: "Membership Fee" },
  { key: "agreeDataUse", label: "Agreed to Data Use" },
  { key: "status", label: "Status" },
  { key: "joinedAt", label: "Joined At" },
  { key: "updatedAt", label: "Updated At" },
];

export default function MembershipPage() {
  return (
    <PageGate title="Members" permission="members.view">
      <Suspense fallback={null}>
        <MembershipView />
      </Suspense>
    </PageGate>
  );
}

type FilterKey = "all" | "pending" | "active" | "inactive" | "unpaid";
const FILTERS: Array<{ key: FilterKey; short: string }> = [
  { key: "all", short: "All" },
  { key: "pending", short: "To review" },
  { key: "active", short: "Approved" },
  { key: "inactive", short: "Not approved" },
  { key: "unpaid", short: "Unpaid" },
];

/** How many people to put on screen at a time ("Show more" adds another batch). */
const PAGE = 40;

/** Ring colour around a member's photo. */
const STATUS_COLOR: Record<Member["status"], string> = { pending: "#F4A62A", active: "#1E8E5A", inactive: "#D23B3B" };

const isUnpaid = (m: Member) => m.paymentStatus !== "PAID";
/**
 * Reads "P00012-photo.jpg", "P00012 nid.pdf", "P00012-1_proof.png" → which member
 * (by PNS ID) and which document. Null when the name doesn't say both.
 */
function parseDocName(name: string): { pnsId: string; kind: MemberDocumentKind } | null {
  const m = name.replace(/\.[^.]+$/, "").match(/^\s*(P(?:NS)?-?\d{1,6})(-\d+)?[\s._-]*(photo|picture|pic|proof|ownership|khatian|mutation|nid|noc)/i);
  if (!m) return null;
  const base = normalizePnsId(m[1]);
  if (!base) return null;
  const word = m[3].toLowerCase();
  const kind: MemberDocumentKind = word === "nid" ? "nid" : word === "noc" ? "noc" : /^(photo|picture|pic)$/.test(word) ? "photo" : "proof";
  return { pnsId: `${base}${m[2] ?? ""}`, kind };
}

/** Imported rows store "NA" for unknown plot parts. */
const plotOf = (m: Member) => {
  const part = (label: string, v: string) => (v && v !== "NA" ? `${label} ${v}` : "");
  return [part("Sector", m.sectorNumber), part("Road", m.roadNumber), part("Plot", m.plotNumber)].filter(Boolean).join(", ") || "—";
};
/** "Today", "3 days ago", or a date once it is older than a month. */
function appliedLabel(value: string | null | undefined): { main: string; sub: string } {
  if (!value) return { main: "—", sub: "" };
  const d = dayjs(value);
  if (!d.isValid()) return { main: "—", sub: "" };
  const days = dayjs().startOf("day").diff(d.startOf("day"), "day");
  const date = d.format("D MMM YYYY");
  if (days <= 0) return { main: "Today", sub: date };
  if (days === 1) return { main: "Yesterday", sub: date };
  if (days < 31) return { main: `${days} days ago`, sub: date };
  return { main: date, sub: "" };
}

function MembershipView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const theme = useTheme();
  const { admin, can } = useAdmin();

  const [startDate, setStartDate] = useState<Dayjs | null>(null);
  const [endDate, setEndDate] = useState<Dayjs | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ by: "applied" | "name"; dir: "asc" | "desc" }>({ by: "applied", dir: "desc" });
  const [limit, setLimit] = useState(PAGE);
  const searchRef = useRef<HTMLInputElement | null>(null);

  // "/" jumps to the search box (unless the user is already typing somewhere).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || (t && /input|textarea|select/i.test(t.tagName)) || t?.isContentEditable) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [moreEl, setMoreEl] = useState<HTMLElement | null>(null);
  const [dateEl, setDateEl] = useState<HTMLElement | null>(null);

  const filterKey = useMemo(() => {
    const params = new URLSearchParams();
    if (startDate) params.set("start", startDate.format("YYYY-MM-DD"));
    if (endDate) params.set("end", endDate.format("YYYY-MM-DD"));
    const query = params.toString();
    return query ? `/api/memberships?${query}` : "/api/memberships";
  }, [startDate, endDate]);

  const { data, mutate, isLoading } = useSWR<MembersResp>(filterKey, getJSON);
  const { ready, parseFile } = useXlsx();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const docsRef = useRef<HTMLInputElement | null>(null);

  /** Many files at once, matched to members by the PNS ID at the start of each file name. */
  const handleDocs = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    try {
      const all = await getJSON<MembersResp>("/api/memberships");
      // Keyed the same way file names are read, so old-style IDs (PNS-00005) match too.
      const keyOf = (id: string) => {
        const m = id.toUpperCase().replace(/\s+/g, "").match(/^(P(?:NS)?-?\d{1,6})(-\d+)?$/);
        const base = m && normalizePnsId(m[1]);
        return base ? `${base}${m[2] ?? ""}` : id.toUpperCase();
      };
      const byPns = new Map(all.members.filter(m => m.pnsId).map(m => [keyOf(String(m.pnsId)), m]));
      const jobs: Array<{ file: File; member: Member; kind: MemberDocumentKind }> = [];
      const problems: string[] = [];
      for (const file of files) {
        const parsed = parseDocName(file.name);
        const member = parsed && byPns.get(parsed.pnsId);
        if (!parsed) problems.push(`${file.name}: name should be like P00012-photo, P00012-proof or P00012-nid`);
        else if (!member) problems.push(`${file.name}: no member with PNS ID ${parsed.pnsId}`);
        else if (parsed.kind === "photo" && !file.type.startsWith("image/")) problems.push(`${file.name}: the photo must be an image`);
        else jobs.push({ file, member, kind: parsed.kind });
      }
      const list = (items: string[]) =>
        items.length ? `<ul style="text-align:left;max-height:180px;overflow:auto;font-size:14px">${items.slice(0, 60).map(x => `<li>${x.replace(/</g, "&lt;")}</li>`).join("")}</ul>` : "";
      if (!jobs.length) {
        Swal.fire({ icon: "warning", title: "Nothing to upload", html: list(problems) });
        return;
      }
      const ok = await Swal.fire({
        icon: "question",
        title: `Upload ${jobs.length} file${jobs.length === 1 ? "" : "s"}?`,
        html: `${problems.length ? `<p>${problems.length} will be left out:</p>${list(problems)}` : ""}<p>A file replaces that member's current document.</p>`,
        showCancelButton: true,
        confirmButtonText: "Upload",
      });
      if (!ok.isConfirmed) return;
      Swal.fire({ title: "Uploading…", html: `0 / ${jobs.length}`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      const failed: string[] = [];
      for (const [i, job] of jobs.entries()) {
        try {
          const fd = new FormData();
          fd.append("kind", job.kind);
          fd.append("file", await shrinkImage(job.file));
          await apiPostForm(`/api/memberships/${job.member.id}/documents`, fd);
        } catch (err) {
          failed.push(`${job.file.name}: ${errorMessage(err, "upload failed")}`);
        }
        const box = Swal.getHtmlContainer();
        if (box) box.textContent = `${i + 1} / ${jobs.length}`;
      }
      await mutate();
      Swal.fire({
        icon: failed.length ? "warning" : "success",
        title: `${jobs.length - failed.length} file${jobs.length - failed.length === 1 ? "" : "s"} uploaded`,
        html: list([...failed, ...problems]),
      });
    } catch (err) {
      Swal.fire({ icon: "error", title: "Upload failed", text: errorMessage(err, "Could not upload the documents.") });
    }
  };

  const statusParam = searchParams.get("status") || "all";
  const filter: FilterKey = (["active", "pending", "inactive", "unpaid"] as const).includes(statusParam as never) ? (statusParam as FilterKey) : "all";
  const allRows = useMemo(() => data?.members || [], [data?.members]);

  const counts = useMemo<Record<FilterKey, number>>(
    () => ({
      all: allRows.length,
      pending: allRows.filter(r => r.status === "pending").length,
      active: allRows.filter(r => r.status === "active").length,
      inactive: allRows.filter(r => r.status === "inactive").length,
      unpaid: allRows.filter(isUnpaid).length,
    }),
    [allRows]
  );

  // Filter strip → search → sort. `rows` is what Export downloads.
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const byFilter = filter === "all" ? allRows : filter === "unpaid" ? allRows.filter(isUnpaid) : allRows.filter(r => r.status === filter);
    const found = !q
      ? byFilter
      : byFilter.filter(r =>
          [r.ownerNameEnglish, r.ownerNameBangla, r.email, r.contactNumber, r.pnsId, r.applicationRef, r.nidNumber, plotOf(r)]
            .filter(Boolean)
            .some(v => String(v).toLowerCase().includes(q))
        );
    const sign = sort.dir === "asc" ? 1 : -1;
    return [...found].sort((a, b) =>
      sort.by === "name" ? sign * a.ownerNameEnglish.localeCompare(b.ownerNameEnglish) : sign * (new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime())
    );
  }, [allRows, filter, search, sort]);

  // `limit` caps how many are on screen; "Show more" raises it.
  const shown = useMemo(() => rows.slice(0, limit), [rows, limit]);
  const dateActive = Boolean(startDate || endDate);
  const filtered = filter !== "all" || search.trim() !== "" || dateActive;

  const setFilter = (v: FilterKey) => {
    setLimit(PAGE);
    router.replace(v === "all" ? pathname : `${pathname}?status=${v}`, { scroll: false });
  };
  const clearAll = () => {
    setSearch("");
    setStartDate(null);
    setEndDate(null);
    setFilter("all");
  };
  const toggleSort = (by: "applied" | "name") => setSort(s => (s.by === by ? { by, dir: s.dir === "asc" ? "desc" : "asc" } : { by, dir: by === "name" ? "asc" : "desc" }));
  const open = (m: Member) => router.push(`/dashboard/membership/${m.id}`);
  const canImpersonate = can("members.impersonate") && !admin?.impersonatedBy;

  // Select mode (members.delete only): rows are ticked instead of opened.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const toggle = (id: number) =>
    setSelected(prev => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const allPicked = rows.length > 0 && rows.every(r => selected.has(r.id));

  /** Delete the ticked members, after the user types DELETE: it cannot be undone. */
  async function deleteSelected() {
    const picked = allRows.filter(r => selected.has(r.id));
    if (!picked.length) return;
    const esc = (v: string) => v.replace(/</g, "&lt;");
    const ask = await Swal.fire({
      icon: "warning",
      title: `Delete ${picked.length} member${picked.length === 1 ? "" : "s"}?`,
      html: `<ul style="text-align:left;max-height:160px;overflow:auto;font-size:14px;margin:0 0 12px">${picked
        .slice(0, 60)
        .map(m => `<li>${esc(m.ownerNameEnglish)} <span style="color:#5B6B64">${esc(m.pnsId || m.applicationRef || "")}</span></li>`)
        .join("")}${picked.length > 60 ? `<li>and ${picked.length - 60} more</li>` : ""}</ul>This cannot be undone. Type <b>DELETE</b> to confirm.`,
      input: "text",
      inputAttributes: { autocapitalize: "characters", "aria-label": "Type DELETE to confirm" },
      inputValidator: v => (v.trim().toUpperCase() === "DELETE" ? null : "Type DELETE to confirm"),
      showCancelButton: true,
      confirmButtonText: "Delete",
      confirmButtonColor: "#D23B3B",
    });
    if (!ask.isConfirmed) return;
    try {
      let done = 0;
      const ids = picked.map(m => m.id);
      // The API takes 500 at a time.
      for (let i = 0; i < ids.length; i += 500) {
        const res = await postJSON<DeleteMembersResponse>("/api/memberships/delete", { ids: ids.slice(i, i + 500) });
        done += res.deleted.length;
      }
      stopSelecting();
      await mutate();
      Swal.fire({ icon: "success", title: `${done} member${done === 1 ? "" : "s"} deleted`, timer: 1500, showConfirmButton: false });
    } catch (e) {
      await mutate();
      Swal.fire({ icon: "error", title: "Failed", text: errorMessage(e, "Could not delete the members.") });
    }
  }

  /**
   * Import from the template. The sheet may name each member's documents
   * (proof, photo, NID); those files are picked together with the sheet and
   * attached to the new members after the import.
   */
  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    const sheet = picked.find(f => SHEET.test(f.name));
    const docs = picked.filter(f => f !== sheet);
    if (!picked.length) return;
    const list = (items: string[]) =>
      items.length ? `<ul style="text-align:left;max-height:180px;overflow:auto;font-size:14px">${items.slice(0, 60).map(x => `<li>${x.replace(/</g, "&lt;")}</li>`).join("")}</ul>` : "";
    try {
      if (!sheet) {
        Swal.fire({ icon: "warning", title: "Select the Excel or CSV file too", text: "Pick the filled-in template together with its documents." });
        return;
      }
      const parsed = (await parseFile(sheet)).map(normalizeImportRow).filter(r => Object.values(r).some(v => v !== ""));
      if (parsed.length === 0) {
        Swal.fire({ icon: "warning", title: "No rows found", text: "Use the template: the first row must be the column headers." });
        return;
      }

      // Documents: a Google Drive link is fetched by the server; a file name is matched to the picked files.
      const byName = new Map<string, File>();
      for (const f of docs) {
        byName.set(f.name.toLowerCase(), f);
        if (!byName.has(stem(f.name.toLowerCase()))) byName.set(stem(f.name.toLowerCase()), f);
      }
      type Want = { index: number; kind: MemberDocumentKind; name: string; file: File | null; url: string | null };
      const wanted: Want[] = [];
      parsed.forEach((r, index) =>
        DOC_COLUMNS.forEach(c => {
          const v = r[c.key];
          if (!v) return;
          if (isLink(v)) return wanted.push({ index, kind: c.kind, name: c.kind, file: null, url: v.trim() });
          const name = baseName(v);
          wanted.push({ index, kind: c.kind, name, url: null, file: byName.get(name) ?? byName.get(stem(name)) ?? null });
        })
      );
      const missing = wanted.filter(w => !w.url && !w.file).map(w => `Row ${w.index + 2}: ${w.name} was not selected`);
      const badPhoto = wanted.filter(w => w.file && w.kind === "photo" && !w.file.type.startsWith("image/")).map(w => `Row ${w.index + 2}: ${w.name} is not an image`);
      const attach = wanted.filter(w => w.url || (w.file && !(w.kind === "photo" && !w.file.type.startsWith("image/"))));
      const links = attach.filter(w => w.url).length;

      const ok = await Swal.fire({
        icon: "question",
        title: `Import ${parsed.length} member${parsed.length === 1 ? "" : "s"}?`,
        html:
          `<p>Rows whose PNS ID already exists are skipped, so re-importing the same file is safe.</p>` +
          (wanted.length ? `<p><b>${attach.length} of ${wanted.length}</b> documents will be attached.</p>` : "") +
          (links ? `<p>${links} come from Google Drive links: the files must be shared as <b>Anyone with the link</b>. Keep this tab open until it finishes.</p>` : "") +
          list([...missing, ...badPhoto]),
        showCancelButton: true,
        confirmButtonText: "Import",
      });
      if (!ok.isConfirmed) return;

      const rowsOut = parsed.map(r => Object.fromEntries(Object.entries(r).filter(([k]) => !DOC_COLUMNS.some(c => c.key === k))));
      const res = await postJSON<ImportMembersResponse>("/api/memberships", rowsOut);

      // Attach the documents of the rows that were imported.
      const idOfRow = new Map(res.created.map(c => [c.row, c.id]));
      const jobs = attach.flatMap(w => {
        const id = idOfRow.get(w.index + 2);
        return id ? [{ ...w, id }] : [];
      });
      const failed: string[] = [];
      if (jobs.length) {
        Swal.fire({ title: "Attaching documents…", html: `0 / ${jobs.length}`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        let done = 0;
        let next = 0;
        const label = (j: (typeof jobs)[number]) => `Row ${j.index + 2}: ${j.url ? `${MEMBER_DOCUMENTS[j.kind].label} link` : j.name}`;
        const work = async () => {
          while (next < jobs.length) {
            const job = jobs[next++];
            try {
              if (job.url) await postJSON(`/api/memberships/${job.id}/documents/link`, { kind: job.kind, url: job.url });
              else {
                const fd = new FormData();
                fd.append("kind", job.kind);
                fd.append("file", await shrinkImage(job.file!));
                await apiPostForm(`/api/memberships/${job.id}/documents`, fd);
              }
            } catch (err) {
              failed.push(`${label(job)}: ${errorMessage(err, "upload failed")}`);
            }
            done += 1;
            const box = Swal.getHtmlContainer();
            if (box) box.textContent = `${done} / ${jobs.length}`;
          }
        };
        await Promise.all(Array.from({ length: Math.min(LINK_WORKERS, jobs.length) }, work));
      }
      await mutate();

      const notes = [
        ...res.skipped.map(s => `Row ${s.row}: ${s.reason}`),
        ...failed,
        ...missing.filter(m => idOfRow.has(Number(m.match(/^Row (\d+)/)?.[1]))),
        ...badPhoto,
      ];
      const attached = jobs.length - failed.length;
      Swal.fire({
        icon: notes.length ? "info" : "success",
        title: `${res.count} member${res.count === 1 ? "" : "s"} imported${attached ? `, ${attached} document${attached === 1 ? "" : "s"} attached` : ""}`,
        html: notes.length ? `<p>Not done:</p>${list(notes)}` : "",
      });
    } catch (err) {
      Swal.fire({ icon: "error", title: "Import failed", text: errorMessage(err, "Make sure the file is an .xlsx or .csv made from the template.") });
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const escapeCsv = (value: unknown) => (value === null || value === undefined ? '""' : `"${String(value).replace(/"/g, '""')}"`);

  /** Downloads exactly the list on screen (current filter, search and dates). */
  const handleDownloadCsv = () => {
    if (!rows.length) return;
    const stamp = dateActive ? `${startDate ? startDate.format("YYYY-MM-DD") : "start"}_${endDate ? endDate.format("YYYY-MM-DD") : "end"}` : filter;
    const csv = [CSV_FIELDS.map(f => `"${f.label}"`).join(","), ...rows.map(row => CSV_FIELDS.map(f => escapeCsv(row[f.key])).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `pns-members-${stamp}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHeader
        title="Members"
        subtitle="Open a person to check their documents and payment, then approve or reject."
        actions={
          <>
            <input ref={inputRef} hidden type="file" multiple accept=".xlsx,.xls,.csv,image/*,application/pdf" onChange={handleImport} />
            <input ref={docsRef} hidden type="file" multiple accept="image/*,application/pdf" onChange={handleDocs} />
            <Button variant="outlined" color="inherit" endIcon={<MoreHorizRounded />} onClick={e => setMoreEl(e.currentTarget)} aria-haspopup="menu">
              Export & import
            </Button>
            <Menu anchorEl={moreEl} open={Boolean(moreEl)} onClose={() => setMoreEl(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }} slotProps={{ paper: { sx: { mt: 1, minWidth: 280, borderRadius: 3 } } }}>
              <MenuItem
                disabled={!rows.length}
                onClick={() => {
                  setMoreEl(null);
                  handleDownloadCsv();
                }}
              >
                <ListItemIcon>
                  <DownloadRounded fontSize="small" />
                </ListItemIcon>
                <ListItemText primary="Export this list" secondary={`${rows.length} ${rows.length === 1 ? "person" : "people"}, opens in Excel`} />
              </MenuItem>
              {can("members.manage") && <Divider />}
              {can("members.manage") && (
                <MenuItem
                  disabled={!ready}
                  onClick={() => {
                    setMoreEl(null);
                    inputRef.current?.click();
                  }}
                >
                  <ListItemIcon>
                    <UploadFileIcon fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary="Import members" secondary={ready ? "Excel or CSV; select its documents with it" : "Loading the Excel reader…"} />
                </MenuItem>
              )}
              {can("members.manage") && (
                <MenuItem
                  onClick={() => {
                    setMoreEl(null);
                    downloadImportTemplate();
                  }}
                >
                  <ListItemIcon>
                    <DescriptionRounded fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary="Download import template" secondary="The columns the import understands" />
                </MenuItem>
              )}
              {can("members.manage") && (
                <MenuItem
                  onClick={() => {
                    setMoreEl(null);
                    docsRef.current?.click();
                  }}
                >
                  <ListItemIcon>
                    <PhotoLibraryRounded fontSize="small" />
                  </ListItemIcon>
                  <ListItemText
                    primary="Upload documents"
                    secondary={`Many at once, named by PNS ID: P00012-${Object.keys(MEMBER_DOCUMENTS).join(", -")}`}
                  />
                </MenuItem>
              )}
              {can("members.delete") && <Divider />}
              {can("members.delete") && (
                <MenuItem
                  disabled={!rows.length}
                  onClick={() => {
                    setMoreEl(null);
                    setSelecting(true);
                  }}
                >
                  <ListItemIcon>
                    <ChecklistRounded fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary="Select members to delete" secondary="For duplicates or test entries" />
                </MenuItem>
              )}
            </Menu>
          </>
        }
      />

      {/* One surface: a command row on top, then the list. */}
      <Card sx={{ overflow: "hidden" }}>
        <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5} alignItems={{ lg: "center" }} sx={{ p: { xs: 1.5, md: 2 } }}>
          {/* Segmented control: the chosen filter lifts out of the track */}
          <Box
            role="tablist"
            aria-label="Filter members"
            sx={{ display: "flex", p: "4px", gap: "2px", borderRadius: "14px", bgcolor: theme.palette.mode === "dark" ? "rgba(255,255,255,.06)" : "rgba(18,36,29,.06)", overflowX: "auto", flexShrink: 0 }}
          >
            {FILTERS.map(f => {
              const on = filter === f.key;
              const n = counts[f.key];
              const urgent = f.key === "pending" && n > 0;
              return (
                <ButtonBase
                  key={f.key}
                  role="tab"
                  aria-selected={on}
                  onClick={() => setFilter(f.key)}
                  sx={{
                    px: 1.5,
                    py: 0.8,
                    gap: 0.75,
                    borderRadius: "10px",
                    whiteSpace: "nowrap",
                    fontSize: 13.5,
                    fontWeight: on ? 700 : 600,
                    color: on ? "text.primary" : "text.secondary",
                    bgcolor: on ? "background.paper" : "transparent",
                    boxShadow: on ? (theme.palette.mode === "dark" ? "0 1px 3px rgba(0,0,0,.5)" : "0 1px 3px rgba(18,36,29,.16), 0 1px 1px rgba(18,36,29,.06)") : "none",
                    transition: "background-color .2s ease, box-shadow .2s ease, color .2s ease",
                    "&:hover": { color: "text.primary" },
                  }}
                >
                  {f.short}
                  <Box
                    component="span"
                    sx={{
                      minWidth: 20,
                      px: 0.6,
                      borderRadius: 999,
                      fontSize: 12,
                      lineHeight: "20px",
                      fontWeight: 700,
                      textAlign: "center",
                      fontVariantNumeric: "tabular-nums",
                      color: urgent ? "#5A3A00" : "text.secondary",
                      bgcolor: urgent ? "warning.main" : theme.palette.mode === "dark" ? "rgba(255,255,255,.08)" : "rgba(18,36,29,.07)",
                    }}
                  >
                    {isLoading ? "…" : n}
                  </Box>
                </ButtonBase>
              );
            })}
          </Box>

          <Box sx={{ flex: 1 }} />

          {/* Search ("/" jumps here), date and sort */}
          <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
            <TextField
              inputRef={searchRef}
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setLimit(PAGE);
              }}
              placeholder="Search members"
              size="small"
              fullWidth
              sx={{ width: { lg: 300 }, "& .MuiOutlinedInput-root": { borderRadius: "12px" } }}
              inputProps={{ "aria-label": "Search members by name, phone, PNS ID or plot" }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRounded fontSize="small" />
                  </InputAdornment>
                ),
                endAdornment: (
                  <InputAdornment position="end">
                    {search ? (
                      <IconButton size="small" aria-label="Clear search" onClick={() => setSearch("")}>
                        <CloseRounded fontSize="small" />
                      </IconButton>
                    ) : (
                      <Box component="kbd" sx={{ display: { xs: "none", md: "block" }, px: 0.75, borderRadius: "6px", border: 1, borderColor: "divider", fontSize: 12, fontFamily: "inherit", color: "text.secondary", lineHeight: "20px" }}>
                        /
                      </Box>
                    )}
                  </InputAdornment>
                ),
              }}
            />
            <Tooltip title={dateActive ? "Change the date range" : "Filter by the date they applied"}>
              <IconButton aria-label="Filter by date applied" onClick={e => setDateEl(e.currentTarget)} sx={{ color: dateActive ? "primary.main" : "text.secondary", bgcolor: dateActive ? alpha(theme.palette.primary.main, 0.1) : "transparent" }}>
                <EventRounded fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={sort.by === "name" ? "Sorted A to Z. Click for newest first." : "Newest first. Click to sort A to Z."}>
              <IconButton aria-label="Change sort order" onClick={() => toggleSort(sort.by === "name" ? "applied" : "name")} sx={{ color: "text.secondary" }}>
                {sort.by === "name" ? <SortByAlphaRounded fontSize="small" /> : <ScheduleRounded fontSize="small" />}
              </IconButton>
            </Tooltip>
            <Popover open={Boolean(dateEl)} anchorEl={dateEl} onClose={() => setDateEl(null)} anchorOrigin={{ vertical: "bottom", horizontal: "left" }} slotProps={{ paper: { sx: { mt: 1, p: 2, borderRadius: 3 } } }}>
          <LocalizationProvider dateAdapter={AdapterDayjs}>
            <Stack spacing={1.5} sx={{ width: 260 }}>
              <DatePicker label="Applied from" value={startDate} onChange={v => { setStartDate(v); setLimit(PAGE); }} slotProps={{ textField: { size: "small" } }} />
              <DatePicker label="Applied until" value={endDate} onChange={v => { setEndDate(v); setLimit(PAGE); }} slotProps={{ textField: { size: "small" } }} />
              <Stack direction="row" justifyContent="space-between">
                <Button size="small" color="inherit" disabled={!dateActive} onClick={() => { setStartDate(null); setEndDate(null); }}>
                  Any time
                </Button>
                <Button size="small" variant="contained" onClick={() => setDateEl(null)}>
                  Done
                </Button>
              </Stack>
            </Stack>
          </LocalizationProvider>
        </Popover>
          </Stack>
        </Stack>

        {dateActive && (
          <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 2, pb: 1.5, mt: -0.5 }}>
            <Chip
              size="small"
              color="primary"
              variant="outlined"
              label={`Applied ${startDate ? startDate.format("D MMM YY") : "any time"} to ${endDate ? endDate.format("D MMM YY") : "today"}`}
              onDelete={() => {
                setStartDate(null);
                setEndDate(null);
              }}
            />
          </Stack>
        )}
        {selecting && (
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ px: 1, py: 0.75, borderTop: 1, borderColor: "divider", bgcolor: alpha(theme.palette.error.main, 0.05) }}>
            <Checkbox
              size="small"
              checked={allPicked}
              indeterminate={!allPicked && selected.size > 0}
              onChange={() => setSelected(allPicked ? new Set() : new Set(rows.map(r => r.id)))}
              inputProps={{ "aria-label": `Select all ${rows.length} in this list` }}
            />
            <Typography variant="body2" sx={{ fontWeight: 700, flex: 1, minWidth: 120 }}>
              {selected.size ? `${selected.size} selected` : `Tick the members to delete, or all ${rows.length} in this list`}
            </Typography>
            <Button size="small" color="error" variant="contained" disableElevation startIcon={<DeleteOutlineRounded />} disabled={!selected.size} onClick={deleteSelected}>
              Delete
            </Button>
            <Button size="small" color="inherit" onClick={stopSelecting}>
              Done
            </Button>
          </Stack>
        )}
        <Divider />

        {isLoading ? (
          <Stack divider={<Divider />}>
            {[0, 1, 2, 3, 4, 5].map(i => (
              <Stack key={i} direction="row" spacing={1.5} alignItems="center" sx={{ px: 2, py: 1.5 }}>
                <Skeleton variant="circular" width={40} height={40} />
                <Box sx={{ flex: 1 }}>
                  <Skeleton width="30%" />
                  <Skeleton width="46%" />
                </Box>
                <Skeleton width={70} />
              </Stack>
            ))}
          </Stack>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<PersonSearchRounded />}
            title={allRows.length === 0 && !dateActive ? "No members yet" : "No one matches"}
            body={allRows.length === 0 && !dateActive ? "Applications appear here as soon as someone applies. You can also import your existing member list." : "Try a different search, or remove the filters."}
            action={
              filtered ? (
                <Button variant="outlined" onClick={clearAll}>
                  Show everyone
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ListScroll>
          <Stack divider={<Divider sx={{ ml: { xs: 2, md: 9 } }} />}>
            {shown.map(m => {
                      const when = appliedLabel(m.joinedAt);
                      const unpaid = isUnpaid(m);
                      return (
                        <Box
                          key={m.id}
                          onClick={() => (selecting ? toggle(m.id) : open(m))}
                          sx={{
                            ...(selecting && selected.has(m.id) && { bgcolor: alpha(theme.palette.error.main, 0.06) }),
                            display: "flex",
                            alignItems: "center",
                            gap: { xs: 1.5, md: 2 },
                            px: 2,
                            py: 1.35,
                            cursor: "pointer",
                            transition: "background-color .15s ease",
                            "&:hover": { bgcolor: "action.hover" },
                            "& .row-actions": { opacity: 0, transition: "opacity .15s ease" },
                            "&:hover .row-actions, &:focus-within .row-actions": { opacity: 1 },
                            "&:hover .row-go": { transform: "translateX(3px)", color: "primary.main" },
                          }}
                        >
                          {selecting && (
                            <Checkbox size="small" checked={selected.has(m.id)} onClick={e => e.stopPropagation()} onChange={() => toggle(m.id)} sx={{ p: 0.5, ml: -0.5 }} inputProps={{ "aria-label": `Select ${m.ownerNameEnglish}` }} />
                          )}
                          {/* photo with a ring in the group's colour */}
                          <Box sx={{ p: "2px", borderRadius: "50%", border: `2px solid ${STATUS_COLOR[m.status]}`, flexShrink: 0 }}>
                            <Avatar src={photoSrc(m.ownerPhoto)} sx={{ width: 36, height: 36, fontSize: 13, fontWeight: 700, bgcolor: alpha(theme.palette.primary.main, 0.12), color: "primary.main" }}>
                              {initials(m.ownerNameEnglish)}
                            </Avatar>
                          </Box>

                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                              <Typography
                                component={Link}
                                href={`/dashboard/membership/${m.id}`}
                                onClick={(e: React.MouseEvent) => (selecting ? e.preventDefault() : e.stopPropagation())}
                                sx={{ fontWeight: 700, fontSize: 15, color: "text.primary", textDecoration: "none", "&:hover": { color: "primary.main" } }}
                                noWrap
                              >
                                {m.ownerNameEnglish}
                              </Typography>
                              {m.membershipType === "ASSOCIATE" && <Chip size="small" variant="outlined" label="Associate" sx={{ height: 20, fontSize: 11, flexShrink: 0 }} />}
                              {unpaid && (
                                <Chip
                                  size="small"
                                  label={m.paymentStatus === "FAILED" ? "Payment failed" : "Fee unpaid"}
                                  sx={{ height: 20, fontSize: 11, fontWeight: 700, flexShrink: 0, color: m.paymentStatus === "FAILED" ? "error.main" : "#8A5A00", bgcolor: m.paymentStatus === "FAILED" ? alpha(theme.palette.error.main, 0.12) : alpha(theme.palette.warning.main, 0.2) }}
                                />
                              )}
                            </Stack>
                            <Typography variant="body2" color="text.secondary" noWrap sx={{ fontSize: 13, mt: 0.15 }}>
                              {plotOf(m)}
                              {m.contactNumber ? `  ·  ${m.contactNumber}` : ""}
                            </Typography>
                          </Box>

                          {/* ID as a quiet tag */}
                          <Box
                            sx={{
                              display: { xs: "none", sm: "block" },
                              px: 1,
                              py: 0.35,
                              borderRadius: "8px",
                              fontSize: 12.5,
                              fontWeight: 700,
                              fontVariantNumeric: "tabular-nums",
                              whiteSpace: "nowrap",
                              flexShrink: 0,
                              color: m.pnsId ? "primary.main" : "text.secondary",
                              bgcolor: m.pnsId ? alpha(theme.palette.primary.main, 0.09) : theme.palette.mode === "dark" ? "rgba(255,255,255,.06)" : "rgba(18,36,29,.05)",
                            }}
                          >
                            {m.pnsId || m.applicationRef || "No ID"}
                          </Box>

                          <Box sx={{ flexShrink: 0, display: { xs: "none", sm: "block" } }}>
                            <StatusChip status={m.status} />
                          </Box>

                          <Typography sx={{ display: { xs: "none", md: "block" }, width: 96, flexShrink: 0, textAlign: "right", fontSize: 13, color: "text.secondary" }} title={when.sub || undefined}>
                            {when.main}
                          </Typography>

                          <Stack direction="row" alignItems="center" sx={{ flexShrink: 0 }}>
                            {canImpersonate && (
                              <Tooltip title="Log in as this member">
                                <IconButton
                                  className="row-actions"
                                  size="small"
                                  aria-label={`Log in as ${m.ownerNameEnglish}`}
                                  onClick={e => {
                                    e.stopPropagation();
                                    loginAsMember(m);
                                  }}
                                  sx={{ display: { xs: "none", sm: "inline-flex" } }}
                                >
                                  <LoginRounded fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            )}
                            <ChevronRightRounded className="row-go" fontSize="small" sx={{ color: "text.disabled", transition: "transform .2s ease, color .2s ease" }} />
                          </Stack>
                        </Box>
                      );
            })}
          </Stack>
          </ListScroll>
        )}

        {!isLoading && rows.length > 0 && (
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, py: 1.25, borderTop: 1, borderColor: "divider" }}>
            <Typography variant="body2" color="text.secondary">
              {rows.length > shown.length ? `Showing ${shown.length} of ${rows.length}` : filtered ? `${rows.length} of ${allRows.length} shown` : `${allRows.length} ${allRows.length === 1 ? "person" : "people"}`}
            </Typography>
            {rows.length > shown.length && (
              <Button size="small" onClick={() => setLimit(l => l + PAGE)}>
                Show {Math.min(PAGE, rows.length - shown.length)} more
              </Button>
            )}
          </Stack>
        )}
      </Card>
    </>
  );
}
