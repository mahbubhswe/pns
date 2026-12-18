"use client";

import React, { useRef, useState } from "react";
import useSWR from "swr";
import Swal from "sweetalert2";
import { Box, Button, ButtonBase, CircularProgress, FormControlLabel, IconButton, Stack, Switch, TextField, Tooltip, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import AddRounded from "@mui/icons-material/AddRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import PhotoCameraRounded from "@mui/icons-material/PhotoCameraRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import GroupsRounded from "@mui/icons-material/GroupsRounded";
import PersonAddAlt1Rounded from "@mui/icons-material/PersonAddAlt1Rounded";
import PageGate from "@/components/dashboard/PageGate";
import { EmptyState, PageHeader } from "@/components/dashboard/ui";
import FormDialog, { FieldLabel } from "@/components/dashboard/FormDialog";
import { ListCard, ListFooter, ListRow, ListRows, ListSearch, ListSkeleton, ListToolbar, Pill, Segmented, Tag, Thumb, matches } from "@/components/dashboard/list";
import { apiDelete, apiPatch, apiPost, apiPostForm, errorMessage, getJSON } from "@/lib/api";
import { initials } from "@/lib/format";
import type { CommitteeListResponse, CommitteeMemberDto, UploadResponse } from "@/types/api";

type Draft = Omit<CommitteeMemberDto, "id"> & { id?: number };
const EMPTY: Draft = { name: "", position: "", bio: "", photoUrl: null, phone: "", email: "", sortOrder: 0, isActive: true };

function CommitteeForm({ draft, onClose, onSaved }: { draft: Draft; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<Draft>(draft);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const set = <K extends keyof Draft>(k: K, val: Draft[K]) => setForm(f => ({ ...f, [k]: val }));

  async function uploadPhoto(file: File) {
    try {
      setUploading(true);
      const fd = new FormData();
      fd.append("file", file);
      const { url } = await apiPostForm<UploadResponse>("/api/admin/upload", fd);
      set("photoUrl", url);
    } catch (e) {
      Swal.fire({ icon: "error", title: "Photo upload failed", text: errorMessage(e) });
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    try {
      setBusy(true);
      const { id, ...body } = form;
      if (id) await apiPatch(`/api/admin/committee/${id}`, body);
      else await apiPost("/api/admin/committee", body);
      onSaved();
    } catch (e) {
      Swal.fire({ icon: "error", title: "Couldn't save", text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog
      title={form.id ? "Edit committee member" : "Add committee member"}
      subtitle="Shown on the public Committee page"
      icon={form.id ? <EditRounded /> : <PersonAddAlt1Rounded />}
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      disabled={uploading || !form.name.trim() || !form.position.trim()}
    >
      <Stack spacing={2.5}>
        <Stack direction="row" spacing={2.5} alignItems="center">
          <input
            ref={fileRef}
            type="file"
            hidden
            accept="image/*"
            onChange={e => {
              const f = e.target.files?.[0];
              if (f) uploadPhoto(f);
              e.currentTarget.value = "";
            }}
          />
          {/* Click the photo to choose one */}
          <ButtonBase
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            aria-label={form.photoUrl ? "Change photo" : "Upload photo"}
            sx={theme => ({
              position: "relative",
              width: 96,
              height: 112,
              borderRadius: "16px",
              overflow: "hidden",
              flexShrink: 0,
              border: form.photoUrl ? "none" : `1.5px dashed ${theme.palette.divider}`,
              bgcolor: form.photoUrl ? "transparent" : alpha(theme.palette.primary.main, 0.05),
              color: "text.secondary",
              "&:hover .photo-hint": { opacity: 1 },
            })}
          >
            {form.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form.photoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              <Stack alignItems="center" spacing={0.5} sx={{ color: "primary.main" }}>
                {uploading ? <CircularProgress size={22} /> : <PhotoCameraRounded />}
                <Typography sx={{ fontSize: 12, fontWeight: 700 }}>Upload</Typography>
              </Stack>
            )}
            {form.photoUrl && (
            <Box
              className="photo-hint"
              sx={{
                position: "absolute",
                inset: "auto 0 0 0",
                py: 0.5,
                display: "grid",
                placeItems: "center",
                color: "#fff",
                bgcolor: "rgba(0,0,0,.45)",
                opacity: uploading ? 1 : 0,
                transition: "opacity .2s ease",
              }}
            >
              {uploading ? <CircularProgress size={16} color="inherit" /> : <PhotoCameraRounded sx={{ fontSize: 18 }} />}
            </Box>
            )}
          </ButtonBase>
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 700 }}>{form.photoUrl ? "Photo" : "Add a photo"}</Typography>
            <Typography variant="body2" color="text.secondary">
              Portrait, JPG or PNG up to 10 MB.
            </Typography>
            {form.photoUrl && (
              <Button size="small" color="inherit" onClick={() => set("photoUrl", null)} sx={{ alignSelf: "flex-start", ml: -1, color: "text.secondary" }}>
                Remove photo
              </Button>
            )}
          </Stack>
        </Stack>

        <Box>
          <FieldLabel>Details</FieldLabel>
          <Stack spacing={2}>
            <TextField label="Name" value={form.name} onChange={e => set("name", e.target.value)} required fullWidth autoFocus={!form.id} />
            <TextField label="Position" placeholder="e.g. President, General Secretary" value={form.position} onChange={e => set("position", e.target.value)} required fullWidth />
            <TextField
              label="Short description"
              placeholder="A few lines about this member"
              value={form.bio || ""}
              onChange={e => set("bio", e.target.value)}
              fullWidth
              multiline
              minRows={3}
              inputProps={{ maxLength: 1000 }}
              helperText={`${(form.bio || "").length}/1000`}
            />
          </Stack>
        </Box>

        <Box>
          <FieldLabel>Contact (optional)</FieldLabel>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <TextField label="Phone" value={form.phone || ""} onChange={e => set("phone", e.target.value)} fullWidth />
            <TextField label="Email" value={form.email || ""} onChange={e => set("email", e.target.value)} fullWidth />
          </Stack>
        </Box>

        <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between" sx={{ p: 1.5, pl: 2, borderRadius: "14px", bgcolor: "action.hover" }}>
          <FormControlLabel control={<Switch checked={form.isActive} onChange={e => set("isActive", e.target.checked)} />} label="Show on website" sx={{ m: 0 }} />
          <TextField
            label="Order"
            type="number"
            size="small"
            value={form.sortOrder}
            onChange={e => set("sortOrder", Math.max(0, Number(e.target.value) || 0))}
            sx={{ width: 96 }}
            title="Lower shows first"
          />
        </Stack>
      </Stack>
    </FormDialog>
  );
}

type Filter = "all" | "shown" | "hidden";

export default function CommitteeAdminPage() {
  const { data, isLoading, mutate } = useSWR<CommitteeListResponse>("/api/admin/committee", getJSON);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const members = data?.members || [];
  const shownCount = members.filter(m => m.isActive).length;
  const rows = members
    .filter(m => (filter === "all" ? true : filter === "shown" ? m.isActive : !m.isActive))
    .filter(m => matches(search, m.name, m.position, m.phone, m.email));

  async function remove(m: CommitteeMemberDto) {
    const ok = await Swal.fire({
      title: `Remove ${m.name}?`,
      text: "To keep them but hide them from the website, edit and turn off \"Show on website\" instead.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Remove",
      confirmButtonColor: "#D23B3B",
    });
    if (!ok.isConfirmed) return;
    try {
      await apiDelete(`/api/admin/committee/${m.id}`);
      await mutate();
    } catch (e) {
      Swal.fire({ icon: "error", title: "Couldn't remove", text: errorMessage(e) });
    }
  }

  const addButton = (
    <Button variant="contained" startIcon={<AddRounded />} onClick={() => setEditing({ ...EMPTY, sortOrder: (members.at(-1)?.sortOrder ?? 0) + 1 })}>
      Add member
    </Button>
  );

  return (
    <PageGate title="Committee" permission="committee.manage">
      <PageHeader
        eyebrow="Community"
        title="Executive committee"
        subtitle="Shown on the public Committee page, in this order."
        actions={
          <Stack direction="row" spacing={1}>
            <Button href="/committee" target="_blank" endIcon={<OpenInNewRounded />}>
              View page
            </Button>
            {addButton}
          </Stack>
        }
      />
      <ListCard>
        <ListToolbar
          filter={
            <Segmented<Filter>
              label="Filter committee members"
              value={filter}
              onChange={setFilter}
              loading={isLoading}
              options={[
                { key: "all", label: "All", count: members.length },
                { key: "shown", label: "On website", count: shownCount },
                { key: "hidden", label: "Hidden", count: members.length - shownCount },
              ]}
            />
          }
        >
          <ListSearch value={search} onChange={setSearch} placeholder="Search by name or position" />
        </ListToolbar>

        {isLoading ? (
          <ListSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<GroupsRounded />}
            title={members.length === 0 ? "No committee members yet" : "No one matches"}
            body={members.length === 0 ? "Add the president, secretary and the other EC members." : "Try a different search or filter."}
            action={members.length === 0 ? addButton : undefined}
          />
        ) : (
          <ListRows>
            {rows.map(m => (
              <ListRow
                key={m.id}
                onClick={() => setEditing(m)}
                leading={<Thumb src={m.photoUrl} tall icon={<Typography sx={{ fontWeight: 800, fontSize: 14 }}>{initials(m.name)}</Typography>} />}
                title={m.name}
                badges={!m.isActive && <Pill label="Hidden" />}
                subtitle={[m.position, m.phone].filter(Boolean).join("  ·  ")}
                tag={<Tag>#{m.sortOrder}</Tag>}
                dim={!m.isActive}
                actions={
                  <>
                    <Tooltip title="Edit">
                      <IconButton size="small" aria-label={`Edit ${m.name}`} onClick={() => setEditing(m)}>
                        <EditRounded fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Remove">
                      <IconButton size="small" color="error" aria-label={`Remove ${m.name}`} onClick={() => remove(m)}>
                        <DeleteOutlineRounded fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </>
                }
              />
            ))}
          </ListRows>
        )}
        {!isLoading && rows.length > 0 && (
          <ListFooter>{rows.length === members.length ? `${members.length} member${members.length === 1 ? "" : "s"}, ${shownCount} on the website` : `${rows.length} of ${members.length} shown`}</ListFooter>
        )}
      </ListCard>
      {editing && (
        <CommitteeForm
          draft={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await mutate();
          }}
        />
      )}
    </PageGate>
  );
}
