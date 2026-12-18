"use client";

import React, { useRef, useState } from "react";
import useSWR from "swr";
import Swal from "sweetalert2";
import { Box, Button, ButtonBase, IconButton, Stack, TextField, Tooltip, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import UploadFileRounded from "@mui/icons-material/UploadFileRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import VisibilityRounded from "@mui/icons-material/VisibilityRounded";
import PictureAsPdfRounded from "@mui/icons-material/PictureAsPdfRounded";
import ImageRounded from "@mui/icons-material/ImageRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import DescriptionRounded from "@mui/icons-material/DescriptionRounded";
import CloudUploadRounded from "@mui/icons-material/CloudUploadRounded";
import PageGate from "@/components/dashboard/PageGate";
import { EmptyState, PageHeader } from "@/components/dashboard/ui";
import FormDialog, { FieldLabel } from "@/components/dashboard/FormDialog";
import { ListCard, ListFooter, ListRow, ListRows, ListSearch, ListSkeleton, ListToolbar, Pill, Segmented, Tag, Thumb, matches, relativeDay } from "@/components/dashboard/list";
import PostAudienceField from "@/components/dashboard/PostAudienceField";
import { DocumentPreviewDialog } from "@/components/documents/DocumentsView";
import { apiDelete, apiPatch, apiPostForm, errorMessage, getJSON } from "@/lib/api";
import { POST_AUDIENCE_LABELS, type PostAudience } from "@/lib/shared/posts";
import type { DocumentsListResponse, SiteDocumentDto } from "@/types/api";

type Draft = { id?: number; title: string; description: string; audience: PostAudience; sortOrder: number };

const sizeLabel = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

function DocumentForm({ draft, onClose, onSaved }: { draft: Draft; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<Draft>(draft);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const isNew = !form.id;

  function pick(f: File | null) {
    setFile(f);
    if (f && !form.title) setForm(d => ({ ...d, title: f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ") }));
  }

  async function save() {
    try {
      setBusy(true);
      if (isNew) {
        if (!file) return;
        const fd = new FormData();
        fd.append("file", file);
        fd.append("title", form.title);
        fd.append("description", form.description);
        fd.append("audience", form.audience);
        fd.append("sortOrder", String(form.sortOrder));
        await apiPostForm("/api/admin/documents", fd);
      } else {
        await apiPatch(`/api/admin/documents/${form.id}`, {
          title: form.title,
          description: form.description,
          audience: form.audience,
          sortOrder: form.sortOrder,
        });
      }
      onSaved();
    } catch (e) {
      Swal.fire({ icon: "error", title: "Couldn't save", text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog
      title={isNew ? "Upload a document" : "Edit document"}
      subtitle={isNew ? "PDF or image, up to 20 MB" : undefined}
      icon={isNew ? <UploadFileRounded /> : <EditRounded />}
      onClose={onClose}
      onSubmit={save}
      submitLabel={isNew ? "Upload" : "Save"}
      busy={busy}
      disabled={!form.title.trim() || (isNew && !file)}
    >
      <Stack spacing={2.5}>
        {isNew && (
          <>
            <input
              ref={fileRef}
              type="file"
              hidden
              accept="application/pdf,image/*"
              onChange={e => {
                pick(e.target.files?.[0] || null);
                e.currentTarget.value = "";
              }}
            />
            {/* Click or drop a file here */}
            <ButtonBase
              onClick={() => fileRef.current?.click()}
              onDragOver={e => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={e => {
                e.preventDefault();
                setOver(false);
                pick(e.dataTransfer.files?.[0] || null);
              }}
              sx={theme => ({
                width: "100%",
                p: 2.5,
                gap: 1.5,
                justifyContent: file ? "flex-start" : "center",
                flexDirection: file ? "row" : "column",
                textAlign: file ? "left" : "center",
                borderRadius: "16px",
                border: `1.5px dashed ${over ? theme.palette.primary.main : theme.palette.divider}`,
                bgcolor: over ? alpha(theme.palette.primary.main, 0.08) : alpha(theme.palette.primary.main, 0.03),
                transition: "border-color .2s ease, background-color .2s ease",
                "&:hover": { borderColor: "primary.main" },
              })}
            >
              {file ? (
                <>
                  <Thumb icon={file.type === "application/pdf" ? <PictureAsPdfRounded /> : <ImageRounded />} tint={file.type === "application/pdf" ? "#D23B3B" : undefined} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 700 }} noWrap>
                      {file.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {sizeLabel(file.size)} · click to choose another
                    </Typography>
                  </Box>
                </>
              ) : (
                <>
                  <CloudUploadRounded color="primary" sx={{ fontSize: 34 }} />
                  <Box>
                    <Typography sx={{ fontWeight: 700 }}>Choose a file or drop it here</Typography>
                    <Typography variant="body2" color="text.secondary">
                      PDF, JPG or PNG
                    </Typography>
                  </Box>
                </>
              )}
            </ButtonBase>
          </>
        )}

        <Box>
          <FieldLabel>Details</FieldLabel>
          <Stack spacing={2}>
            <TextField label="Title" placeholder="e.g. PNS Constitution 2024" value={form.title} onChange={e => setForm(d => ({ ...d, title: e.target.value }))} required fullWidth />
            <TextField label="Description (optional)" value={form.description} onChange={e => setForm(d => ({ ...d, description: e.target.value }))} fullWidth multiline minRows={2} />
          </Stack>
        </Box>

        <PostAudienceField kind="document" value={form.audience} onChange={a => setForm(d => ({ ...d, audience: a }))} />

        <Stack direction="row" spacing={1.5} alignItems="center">
          <TextField
            label="Order"
            type="number"
            size="small"
            value={form.sortOrder}
            onChange={e => setForm(d => ({ ...d, sortOrder: Math.max(0, Number(e.target.value) || 0) }))}
            sx={{ width: 96 }}
          />
          <Typography variant="body2" color="text.secondary">
            Lower numbers show first on the Documents page.
          </Typography>
        </Stack>
      </Stack>
    </FormDialog>
  );
}

type Filter = "all" | PostAudience;

export default function DocumentsAdminPage() {
  const { data, isLoading, mutate } = useSWR<DocumentsListResponse>("/api/admin/documents", getJSON);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [viewing, setViewing] = useState<SiteDocumentDto | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const docs = data?.documents || [];
  const count = (a: PostAudience) => docs.filter(d => d.audience === a).length;
  const rows = docs.filter(d => filter === "all" || d.audience === filter).filter(d => matches(search, d.title, d.description, d.fileName));

  async function remove(d: SiteDocumentDto) {
    const ok = await Swal.fire({ title: `Delete "${d.title}"?`, icon: "warning", showCancelButton: true, confirmButtonText: "Delete", confirmButtonColor: "#D23B3B" });
    if (!ok.isConfirmed) return;
    try {
      await apiDelete(`/api/admin/documents/${d.id}`);
      await mutate();
    } catch (e) {
      Swal.fire({ icon: "error", title: "Couldn't delete", text: errorMessage(e) });
    }
  }

  const uploadButton = (
    <Button variant="contained" startIcon={<UploadFileRounded />} onClick={() => setEditing({ title: "", description: "", audience: "PUBLIC", sortOrder: (docs.at(-1)?.sortOrder ?? 0) + 1 })}>
      Upload document
    </Button>
  );

  return (
    <PageGate title="Documents" permission="documents.manage">
      <PageHeader
        eyebrow="Community"
        title="Documents"
        subtitle="Constitution, certificates and other society documents. Choose who can see each one."
        actions={
          <Stack direction="row" spacing={1}>
            <Button href="/documents" target="_blank" endIcon={<OpenInNewRounded />}>
              View page
            </Button>
            {uploadButton}
          </Stack>
        }
      />
      <ListCard>
        <ListToolbar
          filter={
            <Segmented<Filter>
              label="Filter documents by who can see them"
              value={filter}
              onChange={setFilter}
              loading={isLoading}
              options={[
                { key: "all", label: "All", count: docs.length },
                { key: "PUBLIC", label: "Public", count: count("PUBLIC") },
                { key: "MEMBERS", label: "Members", count: count("MEMBERS") },
                { key: "STAFF", label: "Staff", count: count("STAFF") },
              ]}
            />
          }
        >
          <ListSearch value={search} onChange={setSearch} placeholder="Search documents" />
        </ListToolbar>

        {isLoading ? (
          <ListSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<DescriptionRounded />}
            title={docs.length === 0 ? "No documents yet" : "No document matches"}
            body={docs.length === 0 ? "Upload the PNS Constitution, registration certificate and others." : "Try a different search or filter."}
            action={docs.length === 0 ? uploadButton : undefined}
          />
        ) : (
          <ListRows>
            {rows.map(d => {
              const when = relativeDay(d.createdAt);
              return (
                <ListRow
                  key={d.id}
                  onClick={() => setViewing(d)}
                  leading={<Thumb icon={d.isPdf ? <PictureAsPdfRounded /> : <ImageRounded />} tint={d.isPdf ? "#D23B3B" : undefined} />}
                  title={d.title}
                  badges={<Pill label={POST_AUDIENCE_LABELS[d.audience].label} tone={d.audience === "PUBLIC" ? "success" : d.audience === "MEMBERS" ? "info" : "neutral"} />}
                  subtitle={d.description || d.fileName || ""}
                  tag={<Tag>#{d.sortOrder}</Tag>}
                  meta={when.main}
                  metaTitle={when.sub || undefined}
                  actions={
                    <>
                      <Tooltip title="Preview">
                        <IconButton size="small" aria-label={`Preview ${d.title}`} onClick={() => setViewing(d)}>
                          <VisibilityRounded fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Edit">
                        <IconButton
                          size="small"
                          aria-label={`Edit ${d.title}`}
                          onClick={() => setEditing({ id: d.id, title: d.title, description: d.description || "", audience: d.audience, sortOrder: d.sortOrder })}
                        >
                          <EditRounded fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton size="small" color="error" aria-label={`Delete ${d.title}`} onClick={() => remove(d)}>
                          <DeleteOutlineRounded fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </>
                  }
                />
              );
            })}
          </ListRows>
        )}
        {!isLoading && rows.length > 0 && <ListFooter>{rows.length === docs.length ? `${docs.length} document${docs.length === 1 ? "" : "s"}` : `${rows.length} of ${docs.length} shown`}</ListFooter>}
      </ListCard>
      {editing && (
        <DocumentForm
          draft={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await mutate();
          }}
        />
      )}
      <DocumentPreviewDialog doc={viewing} onClose={() => setViewing(null)} />
    </PageGate>
  );
}
