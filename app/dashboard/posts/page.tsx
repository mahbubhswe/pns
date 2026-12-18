"use client";

import React, { useMemo, useState } from "react";
import useSWR from "swr";
import { useRouter } from "next/navigation";
import { Button, IconButton, Tooltip } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import EditRounded from "@mui/icons-material/EditRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import ArticleRounded from "@mui/icons-material/ArticleRounded";
import PageGate from "@/components/dashboard/PageGate";
import { EmptyState, PageHeader } from "@/components/dashboard/ui";
import { ListCard, ListFooter, ListRow, ListRows, ListSearch, ListSkeleton, ListToolbar, Pill, Segmented, Thumb, matches, relativeDay } from "@/components/dashboard/list";
import { useAdmin } from "@/lib/useAdmin";
import { apiDelete, errorMessage, getJSON } from "@/lib/api";
import { POST_AUDIENCE_LABELS } from "@/lib/shared/posts";
import type { PostDto as Post, PostsListResponse as PostsResp } from "@/types/api";

type Filter = "all" | "published" | "draft";

/** First words of the body, without HTML. */
const excerpt = (html: string | null) =>
  (html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);

export default function PostsPage() {
  const router = useRouter();
  const { data, isLoading, mutate } = useSWR<PostsResp>("/api/admin/posts", getJSON);
  const all = useMemo(() => data?.posts || [], [data]);
  const { can } = useAdmin();
  const manage = can("posts.manage");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");

  const counts = { all: all.length, published: all.filter(p => p.published).length, draft: all.filter(p => !p.published).length };
  const rows = all
    .filter(p => (filter === "all" ? true : filter === "published" ? p.published : !p.published))
    .filter(p => matches(search, p.title, excerpt(p.content)));

  async function confirmAndDelete(post: Post) {
    const Swal = (await import("sweetalert2")).default;
    const result = await Swal.fire({
      title: "Delete post?",
      text: `This will remove "${post.title}".`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      confirmButtonText: "Yes, delete",
    });
    if (!result.isConfirmed) return;
    try {
      await apiDelete(`/api/admin/posts/${post.id}`);
    } catch (e) {
      await Swal.fire({ icon: "error", title: "Failed", text: errorMessage(e) });
      return;
    }
    await mutate();
  }

  return (
    <PageGate title="Posts" permission={["posts.view", "posts.manage"]}>
      <PageHeader
        eyebrow="Community"
        title="Posts"
        subtitle="News, notices and updates for members."
        actions={
          manage && (
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => router.push("/dashboard/posts/new")}>
              Write a post
            </Button>
          )
        }
      />
      <ListCard>
        <ListToolbar
          filter={
            <Segmented<Filter>
              label="Filter posts"
              value={filter}
              onChange={setFilter}
              loading={isLoading}
              options={[
                { key: "all", label: "All", count: counts.all },
                { key: "published", label: "Published", count: counts.published },
                { key: "draft", label: "Drafts", count: counts.draft },
              ]}
            />
          }
        >
          <ListSearch value={search} onChange={setSearch} placeholder="Search posts" />
        </ListToolbar>

        {isLoading ? (
          <ListSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<ArticleRounded />}
            title={all.length === 0 ? "No posts yet" : "No post matches"}
            body={all.length === 0 ? "Write the first notice or news for members." : "Try a different search or filter."}
          />
        ) : (
          <ListRows>
            {rows.map(p => {
              const when = relativeDay(p.created);
              return (
                <ListRow
                  key={p.id}
                  onClick={manage ? () => router.push(`/dashboard/posts/${p.id}`) : undefined}
                  leading={<Thumb src={p.coverUrl} icon={<ArticleRounded />} />}
                  title={p.title}
                  badges={p.audience !== "PUBLIC" && <Pill label={POST_AUDIENCE_LABELS[p.audience].label} tone={p.audience === "MEMBERS" ? "info" : "neutral"} />}
                  subtitle={excerpt(p.content) || "No text yet"}
                  status={<Pill label={p.published ? "Published" : "Draft"} tone={p.published ? "success" : "warning"} />}
                  meta={when.main}
                  metaTitle={when.sub || undefined}
                  dim={!p.published}
                  actions={
                    manage && (
                      <>
                        <Tooltip title="Edit">
                          <IconButton size="small" aria-label={`Edit ${p.title}`} onClick={() => router.push(`/dashboard/posts/${p.id}`)}>
                            <EditRounded fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete">
                          <IconButton size="small" color="error" aria-label={`Delete ${p.title}`} onClick={() => confirmAndDelete(p)}>
                            <DeleteOutlineRounded fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </>
                    )
                  }
                />
              );
            })}
          </ListRows>
        )}
        {!isLoading && rows.length > 0 && <ListFooter>{rows.length === all.length ? `${all.length} post${all.length === 1 ? "" : "s"}` : `${rows.length} of ${all.length} shown`}</ListFooter>}
      </ListCard>
    </PageGate>
  );
}
