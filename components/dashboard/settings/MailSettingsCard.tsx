"use client";

// Site settings → Email: the Gmail account the website sends mail from (its
// address and an app password). Saved on its own (not with "Save settings");
// the password is write-only.
import React, { useEffect, useState } from "react";
import useSWR from "swr";
import { Alert, Button, Card, CardContent, CardHeader, Chip, CircularProgress, Divider, Stack, TextField } from "@mui/material";
import SaveIcon from "@mui/icons-material/Save";
import SendRounded from "@mui/icons-material/SendRounded";
import { apiGet, apiPost, apiPut, errorMessage } from "@/lib/api";
import type { MailSettingsResponse, TestMailResponse } from "@/types/api";

type Form = { user: string; password: string };
const EMPTY: Form = { user: "", password: "" };

const STATE = {
  dashboard: { label: "On · this account", color: "success" },
  environment: { label: "On · server default", color: "info" },
  none: { label: "Off", color: "default" },
} as const;

export default function MailSettingsCard({ onSaved, onError }: { onSaved: (msg: string) => void; onError: (msg: string) => void }) {
  const { data, isLoading, mutate } = useSWR<MailSettingsResponse>("/api/admin/mail", apiGet);
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [testTo, setTestTo] = useState("");
  const [testing, setTesting] = useState(false);
  const m = data?.mail;

  useEffect(() => {
    // An account of another mail service saved earlier is not shown: this card is for Gmail only.
    if (m) setForm({ user: !m.host || m.host === "smtp.gmail.com" ? m.user : "", password: "" });
  }, [m]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm(f => ({ ...f, [key]: value }));

  async function save() {
    setSaving(true);
    try {
      const res = await apiPut<MailSettingsResponse>("/api/admin/mail", {
        // Clearing the address switches this off.
        enabled: Boolean(form.user.trim()),
        // Gmail's own server; the sender is the Gmail address itself.
        host: "",
        port: 587,
        secure: false,
        user: form.user.trim(),
        password: form.password.replace(/\s/g, "") || undefined,
        fromName: m?.fromName ?? "",
        fromEmail: "",
      });
      await mutate(res, { revalidate: false });
      set("password", "");
      onSaved("Email settings saved");
    } catch (err) {
      onError(errorMessage(err, "Could not save the email settings"));
    } finally {
      setSaving(false);
    }
  }

  async function test() {
    setTesting(true);
    try {
      const res = await apiPost<TestMailResponse>("/api/admin/mail/test", { to: testTo });
      onSaved(`Test email sent to ${testTo}${res.source === "environment" ? " (using the server default)" : ""}. Check the inbox and the spam folder.`);
    } catch (err) {
      onError(errorMessage(err, "The test email could not be sent"));
    } finally {
      setTesting(false);
    }
  }

  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      <CardHeader
        title="Outgoing email"
        subheader="The Gmail account the website sends from: application copies, password links and payment receipts."
        action={m && <Chip size="small" color={STATE[m.activeSource].color} label={STATE[m.activeSource].label} sx={{ mt: 1, mr: 1 }} />}
      />
      <CardContent>
        {isLoading ? (
          <CircularProgress size={24} />
        ) : (
          <Stack spacing={2}>
            {m?.activeSource === "none" && <Alert severity="warning">Email is not set up, so the website can&apos;t send any email.</Alert>}
            {m?.activeSource === "environment" && <Alert severity="info">Email is being sent with the server&apos;s built-in settings. Save an email account here to use your own account instead.</Alert>}
            {m?.passwordUnreadable && <Alert severity="error">The saved password can no longer be read (the server secret changed). Enter it again.</Alert>}

            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField label="Gmail address" type="email" value={form.user} onChange={e => set("user", e.target.value)} fullWidth autoComplete="off" placeholder="office@gmail.com" />
              <TextField
                label="App password"
                type="password"
                value={form.password}
                onChange={e => set("password", e.target.value)}
                fullWidth
                autoComplete="new-password"
                placeholder={m?.hasPassword ? "•••••••• (saved)" : ""}
                InputLabelProps={{ shrink: Boolean(m?.hasPassword || form.password) }}
                helperText={m?.hasPassword ? "Leave empty to keep the saved one." : "The 16-letter app password from the Google account, not the normal password."}
              />
            </Stack>
            <div>
              <Button type="button" variant="contained" startIcon={<SaveIcon />} onClick={save} disabled={saving}>
                {saving ? "Saving…" : "Save email settings"}
              </Button>
            </div>

            <Divider />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "flex-start" }}>
              <TextField
                label="Send a test email to"
                type="email"
                size="small"
                value={testTo}
                onChange={e => setTestTo(e.target.value)}
                sx={{ flex: 1, maxWidth: { sm: 360 } }}
                helperText="Uses the saved settings. Save first if you changed something."
              />
              <Button type="button" variant="outlined" startIcon={<SendRounded />} onClick={test} disabled={testing || !testTo} sx={{ mt: { sm: 0.25 } }}>
                {testing ? "Sending…" : "Send test"}
              </Button>
            </Stack>
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}
