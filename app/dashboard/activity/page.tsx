"use client";

// Dashboard → Activity log: who did what, newest first. Entries are written
// by the server for every change; old ones are removed per category.
import React, { useEffect, useState } from "react";
import { Box, Button, Tooltip, Typography } from "@mui/material";
import HistoryRounded from "@mui/icons-material/HistoryRounded";
import PageGate from "@/components/dashboard/PageGate";
import { EmptyState, PageHeader } from "@/components/dashboard/ui";
import { ListCard, ListFooter, ListRow, ListRows, ListSearch, ListSkeleton, ListToolbar, Pill, Segmented, Tag, type Tone } from "@/components/dashboard/list";
import { apiGet, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { ACTIVITY_CATEGORIES, activityCategoryLabel, keepText, type ActivityCategory } from "@/lib/shared/activity";
import type { ActivityDto, ActivityListResponse } from "@/types/api";

type Filter = ActivityCategory | "all";
const TONE: Record<string, Tone> = { auth: "neutral", members: "primary", accounting: "success", payments: "info", content: "neutral", settings: "warning", access: "warning" };
const WHO: Record<string, string> = { staff: "Staff", member: "Member", visitor: "Visitor" };

export default function ActivityPage() {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<ActivityDto[] | null>(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const url = (before?: number) => {
    const p = new URLSearchParams();
    if (filter !== "all") p.set("category", filter);
    if (q) p.set("q", q);
    if (before) p.set("before", String(before));
    return `/api/admin/activity?${p}`;
  };

  useEffect(() => {
    let live = true;
    apiGet<ActivityListResponse>(url())
      .then(res => {
        if (!live) return;
        setItems(res.items);
        setMore(res.more);
        setError("");
      })
      .catch(err => live && setError(errorMessage(err, "Could not load the activity log")));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, q]);

  async function loadMore() {
    if (!items?.length) return;
    setLoadingMore(true);
    try {
      const res = await apiGet<ActivityListResponse>(url(items[items.length - 1].id));
      setItems([...items, ...res.items]);
      setMore(res.more);
    } catch (err) {
      setError(errorMessage(err, "Could not load more"));
    } finally {
      setLoadingMore(false);
    }
  }

  const keep = filter === "all" ? null : ACTIVITY_CATEGORIES.find(c => c.key === filter);

  return (
    <PageGate title="Activity log" permission="activity.view">
      <PageHeader title="Activity log" subtitle="Who did what. Entries can't be edited; old ones are removed automatically." />
      <ListCard>
        <ListToolbar
          filter={
            <Segmented<Filter>
              label="Category"
              value={filter}
              onChange={v => {
                setItems(null);
                setFilter(v);
              }}
              options={[{ key: "all", label: "All" }, ...ACTIVITY_CATEGORIES.map(c => ({ key: c.key as Filter, label: c.label }))]}
            />
          }
        >
          <ListSearch value={search} onChange={setSearch} placeholder="Search a person or record" />
        </ListToolbar>

        {error ? (
          <EmptyState icon={<HistoryRounded />} title={error} />
        ) : !items ? (
          <ListSkeleton rows={8} />
        ) : items.length === 0 ? (
          <EmptyState icon={<HistoryRounded />} title="Nothing here yet" body="Actions appear here as soon as someone makes a change." />
        ) : (
          <ListRows>
            {items.map(x => (
              <ListRow
                key={x.id}
                dim={!x.ok}
                title={
                  <>
                    {x.summary}
                    {x.targetName && (
                      <Box component="span" sx={{ fontWeight: 500, color: "text.secondary" }}>
                        {" "}
                        · {x.targetName}
                      </Box>
                    )}
                  </>
                }
                badges={!x.ok ? <Pill label="Refused" tone="error" /> : undefined}
                subtitle={
                  <>
                    <b>{x.actorName}</b> ({WHO[x.actorType] ?? x.actorType}
                    {x.viaName ? `, by ${x.viaName} logged in as them` : ""}){x.error ? ` · ${x.error}` : x.changes ? ` · ${x.changes}` : ""}
                  </>
                }
                tag={<Tag>{activityCategoryLabel(x.category)}</Tag>}
                status={<Pill label={activityCategoryLabel(x.category)} tone={TONE[x.category] ?? "neutral"} />}
                meta={
                  <Tooltip title={x.ip ? `From ${x.ip}` : ""}>
                    <Typography component="span" variant="body2" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
                      {formatDateTime(x.at)}
                    </Typography>
                  </Tooltip>
                }
              />
            ))}
          </ListRows>
        )}

        <ListFooter
          action={
            more ? (
              <Button size="small" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? "Loading…" : "Show older"}
              </Button>
            ) : undefined
          }
        >
          {keep
            ? keep.keepDays === null
              ? `${keep.label} entries are kept forever.`
              : `${keep.label} entries are kept for ${keepText(keep.keepDays)}.`
            : "Logins are kept for 90 days; payments and accounting forever."}
        </ListFooter>
      </ListCard>
    </PageGate>
  );
}
