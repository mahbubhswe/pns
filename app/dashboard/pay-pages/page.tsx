"use client";

// Dashboard → Website → Payment pages: pages the committee builds to collect
// money online (events, picnics, yearly dues, donations).
import React, { useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dayjs from "dayjs";
import { Alert, Button, IconButton, Tooltip } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import PaymentsRounded from "@mui/icons-material/PaymentsRounded";
import EventRounded from "@mui/icons-material/EventRounded";
import PageGate from "@/components/dashboard/PageGate";
import { EmptyState, PageHeader } from "@/components/dashboard/ui";
import { ListCard, ListFooter, ListRow, ListRows, ListSearch, ListSkeleton, ListToolbar, Pill, Segmented, Tag, Thumb, matches, type Tone } from "@/components/dashboard/list";
import { apiGet, errorMessage } from "@/lib/api";
import { money } from "@/lib/format";
import type { PayPagesResponse } from "@/types/api";

const STATES: Record<string, { label: string; tone: Tone }> = {
  open: { label: "Open", tone: "success" },
  off: { label: "Off", tone: "neutral" },
  deadline: { label: "Date passed", tone: "warning" },
  full: { label: "Full", tone: "warning" },
};

type Filter = "all" | "open" | "closed";

export default function PayPagesPage() {
  const router = useRouter();
  const { data, error, isLoading } = useSWR<PayPagesResponse>("/api/admin/pay-pages", apiGet);
  const all = data?.pages ?? [];
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");

  const openCount = all.filter(p => p.state === "open").length;
  const pages = all
    .filter(p => (filter === "all" ? true : filter === "open" ? p.state === "open" : p.state !== "open"))
    .filter(p => matches(search, p.title, p.category, p.slug, p.venue));
  const total = pages.reduce((n, p) => n + p.stats.paidAmount, 0);

  const newButton = (
    <Button component={Link} href="/dashboard/pay-pages/new" variant="contained" startIcon={<AddRounded />}>
      New payment page
    </Button>
  );

  return (
    <PageGate title="Payment pages" permission="paypages.manage">
      <PageHeader eyebrow="Content" title="Payment pages" subtitle="Collect money online for an event, a picnic, yearly dues or a donation." actions={newButton} />
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorMessage(error, "Could not load payment pages")}
        </Alert>
      )}
      <ListCard>
        <ListToolbar
          filter={
            <Segmented<Filter>
              label="Filter payment pages"
              value={filter}
              onChange={setFilter}
              loading={isLoading}
              options={[
                { key: "all", label: "All", count: all.length },
                { key: "open", label: "Open", count: openCount },
                { key: "closed", label: "Closed", count: all.length - openCount },
              ]}
            />
          }
        >
          <ListSearch value={search} onChange={setSearch} placeholder="Search payment pages" />
        </ListToolbar>

        {isLoading ? (
          <ListSkeleton />
        ) : pages.length === 0 ? (
          <EmptyState
            icon={<PaymentsRounded />}
            title={all.length === 0 ? "No payment pages yet" : "No page matches"}
            body={all.length === 0 ? "Create one for your next event: set the price and share the link." : "Try a different search or filter."}
            action={all.length === 0 ? newButton : undefined}
          />
        ) : (
          <ListRows>
            {pages.map(p => {
              const state = STATES[p.state];
              const when = p.eventDate ? dayjs(p.eventDate).format("D MMM YYYY") : null;
              return (
                <ListRow
                  key={p.id}
                  onClick={() => router.push(`/dashboard/pay-pages/${p.id}`)}
                  leading={<Thumb src={p.coverImage} icon={p.cardTemplateId !== null ? <EventRounded /> : <PaymentsRounded />} />}
                  title={p.title}
                  badges={
                    <>
                      {p.category && <Pill label={p.category} tone="info" />}
                      {p.cardTemplateId !== null && <Pill label="Card" tone="primary" />}
                    </>
                  }
                  subtitle={[`/pay/${p.slug}`, when, p.venue].filter(Boolean).join("  ·  ")}
                  tag={<Tag strong={p.stats.paidAmount > 0}>{money(p.stats.paidAmount, { decimals: false })}</Tag>}
                  status={<Pill label={state.label} tone={state.tone} />}
                  meta={`${p.stats.paidQuantity}${p.maxQuantity !== null ? ` / ${p.maxQuantity}` : ""} paid`}
                  dim={p.state === "off"}
                  actions={
                    <Tooltip title="Open the public page">
                      <IconButton size="small" component="a" href={`/pay/${p.slug}`} target="_blank" rel="noreferrer" aria-label={`Open ${p.title}`}>
                        <OpenInNewRounded fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  }
                />
              );
            })}
          </ListRows>
        )}
        {!isLoading && pages.length > 0 && (
          <ListFooter>
            {pages.length} page{pages.length === 1 ? "" : "s"}, {money(total, { decimals: false })} collected
          </ListFooter>
        )}
      </ListCard>
    </PageGate>
  );
}
