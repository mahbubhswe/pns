"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Badge,
  Box,
  Button,
  ButtonBase,
  Card,
  Chip,
  Divider,
  IconButton,
  InputAdornment,
  ListItemIcon,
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
import AddRounded from "@mui/icons-material/AddRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import TuneRounded from "@mui/icons-material/TuneRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import BlockRounded from "@mui/icons-material/BlockRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import SouthWestRounded from "@mui/icons-material/SouthWestRounded";
import NorthEastRounded from "@mui/icons-material/NorthEastRounded";
import SwapHorizRounded from "@mui/icons-material/SwapHorizRounded";
import Swal from "sweetalert2";
import PageGate from "@/components/dashboard/PageGate";
import { EmptyState, PageHeader, TYPE_META } from "@/components/dashboard/ui";
import VoucherDialog, { VoucherDraft } from "@/components/accounting/VoucherDialog";
import { accountingError, useAccounts, useHeads, type Voucher } from "@/components/accounting/data";
import { apiGet, apiPost } from "@/lib/api";
import { useAdmin } from "@/lib/useAdmin";
import { downloadCsv, formatDate, money } from "@/lib/format";
import type { VoucherType, VouchersResponse as Resp } from "@/types/api";

const startOfYear = () => `${new Date().getFullYear()}-01-01`;

const PAGE = 40;
const TYPES = [
  { key: "ALL", label: "All" },
  { key: "INCOME", label: "Income" },
  { key: "EXPENSE", label: "Expenses" },
  { key: "TRANSFER", label: "Transfers" },
] as const;
const TYPE_ICON: Record<VoucherType, React.ReactNode> = {
  INCOME: <SouthWestRounded fontSize="small" />,
  EXPENSE: <NorthEastRounded fontSize="small" />,
  TRANSFER: <SwapHorizRounded fontSize="small" />,
};

export default function VouchersPage() {
  return (
    <Suspense fallback={null}>
      <Vouchers />
    </Suspense>
  );
}

function Vouchers() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const theme = useTheme();
  const { can } = useAdmin();
  const { accounts } = useAccounts();
  const { heads, loading: headsLoading } = useHeads();

  const [from, setFrom] = useState(startOfYear());
  const [to, setTo] = useState("");
  const [type, setType] = useState<string>("ALL");
  const [accountId, setAccountId] = useState<number | "">("");
  const [headId, setHeadId] = useState<number | "">("");
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [dialog, setDialog] = useState<VoucherDraft | null>(null);
  const [newMenu, setNewMenu] = useState<HTMLElement | null>(null);
  const [filterEl, setFilterEl] = useState<HTMLElement | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const searchRef = useRef<HTMLInputElement>(null);

  // "/" jumps to the search box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  // Deep links: ?new=INCOME&memberId=..&amount=..&party=..&ref=..
  useEffect(() => {
    if (headsLoading) return;
    const n = String(searchParams.get("new") || "").toUpperCase();
    if (["INCOME", "EXPENSE", "TRANSFER"].includes(n) && can("accounting.entry")) {
      const memberId = searchParams.get("memberId");
      const memberHead = heads.find(h => h.type === "INCOME" && h.name === "Membership Fee");
      setDialog({
        type: n as VoucherType,
        memberId: memberId ? Number(memberId) : null,
        amount: searchParams.get("amount") || "",
        partyName: searchParams.get("party") || "",
        reference: searchParams.get("ref") || "",
        headId: memberId && memberHead ? memberHead.id : "",
        description: memberId ? "Membership fee" : "",
      });
      router.replace("/dashboard/accounting/vouchers", { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, headsLoading]);

  const key = useMemo(() => {
    const p = new URLSearchParams();
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (type !== "ALL") p.set("type", type);
    if (accountId) p.set("accountId", String(accountId));
    if (headId) p.set("headId", String(headId));
    if (qDebounced) p.set("q", qDebounced);
    return `/api/accounting/vouchers?${p.toString()}`;
  }, [from, to, type, accountId, headId, qDebounced]);

  const { data, isLoading, mutate } = useSWR<Resp>(key, apiGet);
  const rows = data?.vouchers || [];
  const shown = rows.slice(0, limit);
  const thisYear = from === startOfYear() && !to;
  const extraFilters = (thisYear ? 0 : 1) + (accountId ? 1 : 0) + (headId ? 1 : 0);
  const filtered = extraFilters > 0 || type !== "ALL" || Boolean(q);
  const clearAll = () => {
    setFrom(startOfYear());
    setTo("");
    setAccountId("");
    setHeadId("");
    setType("ALL");
    setQ("");
  };
  const edit = (r: Voucher) =>
    setDialog({
      id: r.id,
      type: r.type,
      date: r.date,
      amount: r.amount,
      headId: r.headId || "",
      accountId: r.accountId,
      toAccountId: r.toAccountId || "",
      partyName: r.partyName || "",
      reference: r.reference || "",
      description: r.description || "",
      attachmentUrl: r.attachmentUrl || "",
      memberId: r.memberId,
    });

  const voidVoucher = async (v: Voucher) => {
    const res = await Swal.fire({
      title: `Void ${v.voucherNo}?`,
      text: "The voucher stays in the books for audit, but stops counting in balances and reports.",
      input: "text",
      inputPlaceholder: "Reason (e.g. duplicate entry)",
      inputValidator: val => (!val || val.trim().length < 3 ? "Please write a short reason" : undefined),
      showCancelButton: true,
      confirmButtonText: "Void voucher",
      confirmButtonColor: "#D23B3B",
    });
    if (!res.isConfirmed) return;
    try {
      await apiPost(`/api/accounting/vouchers/${v.id}/void`, { reason: res.value });
      await mutate();
    } catch (e) {
      Swal.fire({ icon: "error", title: "Couldn't void", text: accountingError(e) });
    }
  };

  const exportCsv = () =>
    downloadCsv(
      `pns-vouchers-${from || "all"}_${to || "today"}.csv`,
      ["Date", "Voucher no", "Type", "Status", "Head", "From account", "To account", "Party", "Reference", "Notes", "Amount"],
      rows.map(r => [r.date, r.voucherNo, r.type, r.status, r.headName || "", r.accountName, r.toAccountName || "", r.partyName || "", r.reference || "", r.description || "", r.amount.toFixed(2)])
    );

  const t = data?.totals;

  return (
    <PageGate title="Vouchers" permission={["accounting.view", "accounting.entry"]}>
      <PageHeader
        title="Vouchers"
        actions={
          <>
            <Button variant="outlined" startIcon={<DownloadRounded />} onClick={exportCsv} disabled={!rows.length}>
              Export
            </Button>
            {can("accounting.entry") && (
              <>
                <Button variant="contained" startIcon={<AddRounded />} onClick={e => setNewMenu(e.currentTarget)}>
                  New voucher
                </Button>
                <Menu anchorEl={newMenu} open={!!newMenu} onClose={() => setNewMenu(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }}>
                  {[
                    { t: "INCOME" as const, label: "Income — money received", icon: <SouthWestRounded sx={{ color: TYPE_META.INCOME.color }} /> },
                    { t: "EXPENSE" as const, label: "Expense — money paid", icon: <NorthEastRounded sx={{ color: TYPE_META.EXPENSE.color }} /> },
                    { t: "TRANSFER" as const, label: "Transfer — between accounts", icon: <SwapHorizRounded sx={{ color: TYPE_META.TRANSFER.color }} /> },
                  ].map(o => (
                    <MenuItem
                      key={o.t}
                      onClick={() => {
                        setNewMenu(null);
                        setDialog({ type: o.t });
                      }}
                    >
                      <ListItemIcon>{o.icon}</ListItemIcon>
                      {o.label}
                    </MenuItem>
                  ))}
                </Menu>
              </>
            )}
          </>
        }
      />

      {/* One surface: a command row on top, then the list. */}
      <Card sx={{ overflow: "hidden" }}>
        <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5} alignItems={{ lg: "center" }} sx={{ p: { xs: 1.5, md: 2 } }}>
          <Box role="tablist" aria-label="Filter vouchers by type" sx={{ display: "flex", p: "4px", gap: "2px", borderRadius: "14px", bgcolor: theme.palette.mode === "dark" ? "rgba(255,255,255,.06)" : "rgba(18,36,29,.06)", overflowX: "auto", flexShrink: 0 }}>
            {TYPES.map(f => {
              const on = type === f.key;
              return (
                <ButtonBase
                  key={f.key}
                  role="tab"
                  aria-selected={on}
                  onClick={() => {
                    setType(f.key);
                    setLimit(PAGE);
                  }}
                  sx={{
                    px: 1.75,
                    py: 0.8,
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
                  {f.label}
                </ButtonBase>
              );
            })}
          </Box>

          <Box sx={{ flex: 1 }} />

          <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
            <TextField
              inputRef={searchRef}
              value={q}
              onChange={e => {
                setQ(e.target.value);
                setLimit(PAGE);
              }}
              placeholder="Search vouchers"
              size="small"
              fullWidth
              sx={{ width: { lg: 300 }, "& .MuiOutlinedInput-root": { borderRadius: "12px" } }}
              inputProps={{ "aria-label": "Search by voucher number, party or reference" }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRounded fontSize="small" />
                  </InputAdornment>
                ),
                endAdornment: (
                  <InputAdornment position="end">
                    {q ? (
                      <IconButton size="small" aria-label="Clear search" onClick={() => setQ("")}>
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
            <Tooltip title="Dates, account and head">
              <IconButton aria-label="More filters" onClick={e => setFilterEl(e.currentTarget)} sx={{ color: extraFilters ? "primary.main" : "text.secondary", bgcolor: extraFilters ? alpha(theme.palette.primary.main, 0.1) : "transparent" }}>
                <Badge color="primary" variant="dot" invisible={!extraFilters}>
                  <TuneRounded fontSize="small" />
                </Badge>
              </IconButton>
            </Tooltip>
            <Popover open={Boolean(filterEl)} anchorEl={filterEl} onClose={() => setFilterEl(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }} slotProps={{ paper: { sx: { mt: 1, p: 2, borderRadius: 3 } } }}>
              <Stack spacing={1.5} sx={{ width: 280 }}>
                <Stack direction="row" spacing={1}>
                  <TextField size="small" type="date" label="From" value={from} onChange={e => setFrom(e.target.value)} InputLabelProps={{ shrink: true }} fullWidth />
                  <TextField size="small" type="date" label="To" value={to} onChange={e => setTo(e.target.value)} InputLabelProps={{ shrink: true }} fullWidth />
                </Stack>
                <TextField select size="small" label="Account" value={accountId} onChange={e => setAccountId(e.target.value ? Number(e.target.value) : "")}>
                  <MenuItem value="">All accounts</MenuItem>
                  {accounts.map(a => (
                    <MenuItem key={a.id} value={a.id}>
                      {a.name}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField select size="small" label="Head" value={headId} onChange={e => setHeadId(e.target.value ? Number(e.target.value) : "")}>
                  <MenuItem value="">All heads</MenuItem>
                  {heads.map(h => (
                    <MenuItem key={h.id} value={h.id}>
                      {h.name}
                      <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                        {h.type === "INCOME" ? "income" : "expense"}
                      </Typography>
                    </MenuItem>
                  ))}
                </TextField>
                <Stack direction="row" justifyContent="space-between">
                  <Button
                    size="small"
                    color="inherit"
                    disabled={!extraFilters}
                    onClick={() => {
                      setFrom(startOfYear());
                      setTo("");
                      setAccountId("");
                      setHeadId("");
                    }}
                  >
                    Reset
                  </Button>
                  <Button size="small" variant="contained" onClick={() => setFilterEl(null)}>
                    Done
                  </Button>
                </Stack>
              </Stack>
            </Popover>
          </Stack>
        </Stack>

        {/* What is being shown, and what it adds up to. */}
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }} justifyContent="space-between" sx={{ px: 2, py: 1.25, borderTop: 1, borderBottom: 1, borderColor: "divider", bgcolor: alpha(theme.palette.text.primary, 0.02) }}>
          <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
            {thisYear ? (
              <Typography variant="body2" color="text.secondary">
                This year
              </Typography>
            ) : (
              <Chip
                size="small"
                color="primary"
                variant="outlined"
                label={from || to ? `${from ? formatDate(from) : "Start"} to ${to ? formatDate(to) : "today"}` : "All time"}
                onDelete={() => {
                  setFrom(startOfYear());
                  setTo("");
                }}
              />
            )}
            {accountId !== "" && <Chip size="small" color="primary" variant="outlined" label={accounts.find(a => a.id === accountId)?.name || "Account"} onDelete={() => setAccountId("")} />}
            {headId !== "" && <Chip size="small" color="primary" variant="outlined" label={heads.find(h => h.id === headId)?.name || "Head"} onDelete={() => setHeadId("")} />}
          </Stack>
          <Stack direction="row" spacing={3}>
            <Total label="In" value={t?.income} color={TYPE_META.INCOME.color} />
            <Total label="Out" value={t?.expense} color={TYPE_META.EXPENSE.color} />
            <Total label="Net" value={t ? t.income - t.expense : undefined} />
          </Stack>
        </Stack>

        {isLoading ? (
          <Stack divider={<Divider />}>
            {[0, 1, 2, 3, 4, 5].map(i => (
              <Stack key={i} direction="row" spacing={1.5} alignItems="center" sx={{ px: 2, py: 1.5 }}>
                <Skeleton variant="circular" width={36} height={36} />
                <Box sx={{ flex: 1 }}>
                  <Skeleton width="30%" />
                  <Skeleton width="46%" />
                </Box>
                <Skeleton width={90} />
              </Stack>
            ))}
          </Stack>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<ReceiptLongRounded />}
            title={filtered ? "No voucher matches" : "No vouchers this year"}
            body={filtered ? "Try a different search, or remove the filters." : "Record money received or paid with New voucher."}
            action={
              filtered ? (
                <Button variant="outlined" onClick={clearAll}>
                  Show this year
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Stack divider={<Divider sx={{ ml: { xs: 2, md: 8.5 } }} />}>
            {shown.map(r => {
              const isVoid = r.status === "VOID";
              const c = isVoid ? theme.palette.text.disabled : TYPE_META[r.type].color;
              const sign = r.type === "INCOME" ? "+" : r.type === "EXPENSE" ? "−" : "";
              const title = r.type === "TRANSFER" ? `${r.accountName} → ${r.toAccountName}` : r.headName;
              return (
                <Box
                  key={r.id}
                  onClick={() => router.push(`/dashboard/accounting/vouchers/${r.id}`)}
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: { xs: 1.5, md: 2 },
                    px: 2,
                    py: 1.35,
                    cursor: "pointer",
                    opacity: isVoid ? 0.6 : 1,
                    transition: "background-color .15s ease",
                    "&:hover": { bgcolor: "action.hover" },
                    "& .row-actions": { opacity: 0, transition: "opacity .15s ease" },
                    "&:hover .row-actions, &:focus-within .row-actions": { opacity: 1 },
                    "&:hover .row-go": { transform: "translateX(3px)", color: "primary.main" },
                  }}
                >
                  <Box sx={{ width: 36, height: 36, borderRadius: "50%", display: "grid", placeItems: "center", flexShrink: 0, color: c, bgcolor: alpha(c, 0.12) }}>{TYPE_ICON[r.type]}</Box>

                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 700, fontSize: 15 }} noWrap>
                        {title}
                      </Typography>
                      {isVoid && <Chip size="small" label="Void" sx={{ height: 20, fontSize: 11, fontWeight: 700, flexShrink: 0 }} />}
                    </Stack>
                    <Typography variant="body2" color="text.secondary" noWrap sx={{ fontSize: 13, mt: 0.15 }}>
                      {[r.partyName, r.description, r.reference].filter(Boolean).join("  ·  ") || "—"}
                    </Typography>
                  </Box>

                  {/* Voucher number as a quiet tag */}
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
                      color: "text.secondary",
                      textDecoration: isVoid ? "line-through" : "none",
                      bgcolor: theme.palette.mode === "dark" ? "rgba(255,255,255,.06)" : "rgba(18,36,29,.05)",
                    }}
                  >
                    {r.voucherNo}
                  </Box>

                  {r.type !== "TRANSFER" && (
                    <Typography noWrap sx={{ display: { xs: "none", lg: "block" }, width: 150, flexShrink: 0, fontSize: 13, color: "text.secondary" }}>
                      {r.accountName}
                    </Typography>
                  )}
                  {r.type === "TRANSFER" && <Box sx={{ display: { xs: "none", lg: "block" }, width: 150, flexShrink: 0 }} />}

                  <Typography sx={{ display: { xs: "none", md: "block" }, width: 92, flexShrink: 0, fontSize: 13, color: "text.secondary" }}>{formatDate(r.date)}</Typography>

                  <Typography sx={{ width: { xs: 104, md: 128 }, flexShrink: 0, textAlign: "right", fontWeight: 800, fontVariantNumeric: "tabular-nums", color: c, textDecoration: isVoid ? "line-through" : "none" }}>
                    {sign}
                    {money(r.amount)}
                  </Typography>

                  <Stack direction="row" alignItems="center" sx={{ flexShrink: 0 }}>
                    {can("accounting.entry") && !isVoid && (
                      <Tooltip title="Edit">
                        <IconButton
                          className="row-actions"
                          size="small"
                          aria-label={`Edit ${r.voucherNo}`}
                          onClick={e => {
                            e.stopPropagation();
                            edit(r);
                          }}
                          sx={{ display: { xs: "none", sm: "inline-flex" } }}
                        >
                          <EditRounded fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                    {can("accounting.void") && !isVoid && (
                      <Tooltip title="Void (it stays in the books)">
                        <IconButton
                          className="row-actions"
                          size="small"
                          aria-label={`Void ${r.voucherNo}`}
                          onClick={e => {
                            e.stopPropagation();
                            voidVoucher(r);
                          }}
                          sx={{ display: { xs: "none", sm: "inline-flex" } }}
                        >
                          <BlockRounded fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                    <ChevronRightRounded className="row-go" fontSize="small" sx={{ color: "text.disabled", transition: "transform .2s ease, color .2s ease" }} />
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        )}

        {!isLoading && rows.length > 0 && (
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, py: 1.25, borderTop: 1, borderColor: "divider" }}>
            <Typography variant="body2" color="text.secondary">
              {rows.length > shown.length ? `Showing ${shown.length} of ${rows.length}` : `${rows.length} voucher${rows.length === 1 ? "" : "s"}`}
            </Typography>
            {rows.length > shown.length && (
              <Button size="small" onClick={() => setLimit(l => l + PAGE)}>
                Show {Math.min(PAGE, rows.length - shown.length)} more
              </Button>
            )}
          </Stack>
        )}
      </Card>

      <VoucherDialog
        open={!!dialog}
        initial={dialog}
        onClose={() => setDialog(null)}
        onSaved={async (v, created) => {
          setDialog(null);
          await mutate();
          if (created) {
            const r = await Swal.fire({
              icon: "success",
              title: `${v.voucherNo} saved`,
              text: `${money(v.amount)} recorded. Print a receipt now?`,
              showCancelButton: true,
              confirmButtonText: "Open voucher",
              cancelButtonText: "Done",
              confirmButtonColor: "#0F6E56",
            });
            if (r.isConfirmed) router.push(`/dashboard/accounting/vouchers/${v.id}`);
          }
        }}
      />
    </PageGate>
  );
}

function Total({ label, value, color }: { label: string; value?: number; color?: string }) {
  return (
    <Box sx={{ textAlign: "right" }}>
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
        {label}
      </Typography>
      <Typography sx={{ fontWeight: 800, fontVariantNumeric: "tabular-nums", color: color || "text.primary" }}>{value === undefined ? "—" : money(value, { decimals: false })}</Typography>
    </Box>
  );
}
