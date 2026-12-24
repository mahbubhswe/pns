"use client";

// components/dashboard/list.tsx — the list layout first used on the Members
// page: one card with a command row (segmented filter + search) on top, quiet
// rows below and a count at the bottom. Shared by Posts, Committee, Documents
// and Payment pages so they look and behave the same.
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dayjs from "dayjs";
import { Box, ButtonBase, Card, Divider, IconButton, InputAdornment, Skeleton, Stack, TextField, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import SearchRounded from "@mui/icons-material/SearchRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";

/** The whole list sits on one card. */
export function ListCard({ children }: { children: React.ReactNode }) {
  return <Card sx={{ overflow: "hidden" }}>{children}</Card>;
}

/** Filter on the left, search (and anything else) on the right; a divider under it. */
export function ListToolbar({ filter, children }: { filter?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <>
      <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5} alignItems={{ lg: "center" }} sx={{ p: { xs: 1.5, md: 2 } }}>
        {filter}
        <Box sx={{ flex: 1 }} />
        <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
          {children}
        </Stack>
      </Stack>
      <Divider />
    </>
  );
}

export type SegmentOption<K extends string> = { key: K; label: string; count?: number; /** Count in amber: needs attention. */ urgent?: boolean };

/** Segmented control: the chosen option lifts out of the track. */
export function Segmented<K extends string>({
  label,
  options,
  value,
  onChange,
  loading,
}: {
  label: string;
  options: SegmentOption<K>[];
  value: K;
  onChange: (key: K) => void;
  loading?: boolean;
}) {
  const theme = useTheme();
  const dark = theme.palette.mode === "dark";
  return (
    <Box role="tablist" aria-label={label} sx={{ display: "flex", p: "4px", gap: "2px", borderRadius: "14px", bgcolor: dark ? "rgba(255,255,255,.06)" : "rgba(18,36,29,.06)", overflowX: "auto", flexShrink: 0 }}>
      {options.map(o => {
        const on = value === o.key;
        const urgent = Boolean(o.urgent && o.count);
        return (
          <ButtonBase
            key={o.key}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.key)}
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
              boxShadow: on ? (dark ? "0 1px 3px rgba(0,0,0,.5)" : "0 1px 3px rgba(18,36,29,.16), 0 1px 1px rgba(18,36,29,.06)") : "none",
              transition: "background-color .2s ease, box-shadow .2s ease, color .2s ease",
              "&:hover": { color: "text.primary" },
            }}
          >
            {o.label}
            {o.count !== undefined && (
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
                  bgcolor: urgent ? "warning.main" : dark ? "rgba(255,255,255,.08)" : "rgba(18,36,29,.07)",
                }}
              >
                {loading ? "…" : o.count}
              </Box>
            )}
          </ButtonBase>
        );
      })}
    </Box>
  );
}

/** Search box; "/" anywhere on the page jumps into it. */
export function ListSearch({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label?: string }) {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || (t && /input|textarea|select/i.test(t.tagName)) || t?.isContentEditable) return;
      e.preventDefault();
      ref.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <TextField
      inputRef={ref}
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      size="small"
      fullWidth
      sx={{ width: { lg: 300 }, "& .MuiOutlinedInput-root": { borderRadius: "12px" } }}
      inputProps={{ "aria-label": label ?? placeholder }}
      InputProps={{
        startAdornment: (
          <InputAdornment position="start">
            <SearchRounded fontSize="small" />
          </InputAdornment>
        ),
        endAdornment: (
          <InputAdornment position="end">
            {value ? (
              <IconButton size="small" aria-label="Clear search" onClick={() => onChange("")}>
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
  );
}

export type Tone = "success" | "warning" | "error" | "info" | "primary" | "neutral";

/** Small coloured label inside a row (status, audience, "Hidden"…). */
export function Pill({ label, tone = "neutral" }: { label: React.ReactNode; tone?: Tone }) {
  const theme = useTheme();
  const dark = theme.palette.mode === "dark";
  const color =
    tone === "neutral" ? theme.palette.text.secondary : tone === "warning" ? (dark ? theme.palette.warning.light : "#8A5A00") : theme.palette[tone].main;
  const bg = tone === "neutral" ? (dark ? "rgba(255,255,255,.08)" : "rgba(18,36,29,.06)") : alpha(tone === "warning" ? theme.palette.warning.main : theme.palette[tone].main, tone === "warning" ? 0.2 : 0.12);
  return (
    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", height: 20, px: 0.9, borderRadius: 999, fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap", flexShrink: 0, color, bgcolor: bg }}>
      {label}
    </Box>
  );
}

/** Quiet tag on the right of a row (an ID, an amount, an order number). */
export function Tag({ children, strong }: { children: React.ReactNode; strong?: boolean }) {
  const theme = useTheme();
  return (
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
        color: strong ? "primary.main" : "text.secondary",
        bgcolor: strong ? alpha(theme.palette.primary.main, 0.09) : theme.palette.mode === "dark" ? "rgba(255,255,255,.06)" : "rgba(18,36,29,.05)",
      }}
    >
      {children}
    </Box>
  );
}

/** Square thumbnail (cover, photo) or an icon tile when there is no picture. */
export function Thumb({ src, icon, tint, round, tall }: { src?: string | null; icon?: React.ReactNode; tint?: string; round?: boolean; tall?: boolean }) {
  const theme = useTheme();
  const c = tint ?? theme.palette.primary.main;
  return (
    <Box
      sx={{
        width: 40,
        height: tall ? 46 : 40,
        borderRadius: round ? "50%" : "10px",
        overflow: "hidden",
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        color: c,
        bgcolor: alpha(c, 0.1),
        "& svg": { fontSize: 20 },
      }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        icon
      )}
    </Box>
  );
}

/**
 * One row. Click (or `href`) opens it; `actions` appear on hover (always on
 * touch screens); a chevron shows the row leads somewhere.
 */
export function ListRow({
  leading,
  title,
  badges,
  subtitle,
  tag,
  status,
  meta,
  metaTitle,
  actions,
  onClick,
  href,
  dim,
}: {
  leading?: React.ReactNode;
  title: React.ReactNode;
  badges?: React.ReactNode;
  subtitle?: React.ReactNode;
  tag?: React.ReactNode;
  status?: React.ReactNode;
  meta?: React.ReactNode;
  metaTitle?: string;
  actions?: React.ReactNode;
  onClick?: () => void;
  href?: string;
  /** Greyed out (hidden, switched off). */
  dim?: boolean;
}) {
  const go = Boolean(onClick || href);
  const linkProps = href ? { component: Link, href } : {};
  return (
    <Box
      {...linkProps}
      onClick={onClick}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: { xs: 1.5, md: 2 },
        px: 2,
        py: 1.35,
        color: "inherit",
        textDecoration: "none",
        cursor: go ? "pointer" : "default",
        transition: "background-color .15s ease",
        "&:hover": { bgcolor: "action.hover" },
        "& .row-actions": { opacity: { xs: 1, md: 0 }, transition: "opacity .15s ease" },
        "&:hover .row-actions, &:focus-within .row-actions": { opacity: 1 },
        "&:hover .row-go": { transform: "translateX(3px)", color: "primary.main" },
      }}
    >
      {leading && <Box sx={{ opacity: dim ? 0.55 : 1, flexShrink: 0 }}>{leading}</Box>}
      <Box sx={{ flex: 1, minWidth: 0, opacity: dim ? 0.65 : 1 }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, fontSize: 15 }} noWrap>
            {title}
          </Typography>
          {badges}
        </Stack>
        {subtitle && (
          <Typography variant="body2" color="text.secondary" noWrap sx={{ fontSize: 13, mt: 0.15 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {tag}
      {status && <Box sx={{ flexShrink: 0, display: { xs: "none", sm: "block" } }}>{status}</Box>}
      {meta !== undefined && (
        <Typography sx={{ display: { xs: "none", md: "block" }, width: 96, flexShrink: 0, textAlign: "right", fontSize: 13, color: "text.secondary" }} title={metaTitle}>
          {meta}
        </Typography>
      )}
      {(actions || go) && (
        <Stack direction="row" alignItems="center" sx={{ flexShrink: 0 }}>
          {actions && (
            <Stack direction="row" className="row-actions" onClick={e => e.stopPropagation()}>
              {actions}
            </Stack>
          )}
          {go && <ChevronRightRounded className="row-go" fontSize="small" sx={{ color: "text.disabled", transition: "transform .2s ease, color .2s ease" }} />}
        </Stack>
      )}
    </Box>
  );
}

/** Rows divided by hairlines that start after the leading picture. */
/** Room kept under the rows for the footer and the page's bottom padding. */
const BELOW_ROWS = 96;

/**
 * The rows scroll inside the card, so the command row above them stays in
 * place and the page itself does not move. The height is measured, not a
 * fixed calc(), because what sits above the list differs from page to page
 * (a date chip, the "log in as" banner).
 */
export function ListScroll({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [max, setMax] = useState<number | null>(null);
  useEffect(() => {
    const measure = () => {
      const el = ref.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      // Never shorter than a few rows: on a very short window the page scrolls a little instead.
      setMax(Math.max(260, Math.floor(window.innerHeight - top - BELOW_ROWS)));
    };
    measure();
    window.addEventListener("resize", measure);
    const watch = new ResizeObserver(measure);
    watch.observe(document.body);
    return () => {
      window.removeEventListener("resize", measure);
      watch.disconnect();
    };
  }, []);
  return (
    <Box ref={ref} sx={{ maxHeight: max ?? undefined, overflowY: "auto", overscrollBehavior: "contain", "@media print": { maxHeight: "none", overflow: "visible" } }}>
      {children}
    </Box>
  );
}

export function ListRows({ children }: { children: React.ReactNode }) {
  return (
    <ListScroll>
      <Stack divider={<Divider sx={{ ml: { xs: 2, md: 9 } }} />}>{children}</Stack>
    </ListScroll>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Stack divider={<Divider />}>
      {Array.from({ length: rows }, (_, i) => (
        <Stack key={i} direction="row" spacing={1.5} alignItems="center" sx={{ px: 2, py: 1.5 }}>
          <Skeleton variant="rounded" width={40} height={40} sx={{ borderRadius: "10px" }} />
          <Box sx={{ flex: 1 }}>
            <Skeleton width="30%" />
            <Skeleton width="46%" />
          </Box>
          <Skeleton width={70} />
        </Stack>
      ))}
    </Stack>
  );
}

export function ListFooter({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, py: 1.25, borderTop: 1, borderColor: "divider" }}>
      <Typography variant="body2" color="text.secondary">
        {children}
      </Typography>
      {action}
    </Stack>
  );
}

/** "Today", "Yesterday", "5 days ago" or the date; `sub` is the full date for a tooltip. */
export function relativeDay(value: string | null | undefined): { main: string; sub: string } {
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

/** Lower-case text match across several fields. */
export const matches = (q: string, ...fields: Array<string | null | undefined>) => {
  const needle = q.trim().toLowerCase();
  return !needle || fields.some(f => (f ?? "").toLowerCase().includes(needle));
};
