"use client";

// Site settings → Payment: the Moneybag API key. Saved on its own (not with
// "Save settings"); the key is write-only and never shown again.
import React, { useEffect, useState } from "react";
import useSWR from "swr";
import { Alert, Button, Card, CardContent, CardHeader, Chip, CircularProgress, FormControlLabel, IconButton, InputAdornment, MenuItem, Stack, Switch, TextField, Typography } from "@mui/material";
import SaveIcon from "@mui/icons-material/Save";
import AddRounded from "@mui/icons-material/AddRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import { PAY_METHOD_LIMITS, totalWithCharge } from "@/lib/shared/charge";
import { apiGet, apiPut, errorMessage } from "@/lib/api";
import type { FundAccountsResponse, GatewaySettingsDto, GatewaySettingsResponse, LedgerHeadsResponse } from "@/types/api";

export default function GatewaySettingsCard({ onSaved, onError }: { onSaved: (msg: string) => void; onError: (msg: string) => void }) {
  const { data, isLoading, mutate } = useSWR<GatewaySettingsResponse>("/api/admin/payment-gateway", apiGet);
  const [form, setForm] = useState<Omit<GatewaySettingsDto, "hasKey" | "keyUnreadable"> & { apiKey: string }>({
    enabled: false,
    sandbox: true,
    apiKey: "",
    liveUrl: "",
    incomeAccountId: null,
    incomeHeadId: null,
    methods: [],
  });
  // Rates are typed as text ("2.3") and turned into numbers on save.
  const [rates, setRates] = useState<Record<string, string>>({});
  // Lists for the bookkeeping choice; empty when this user can't see the accounts.
  const { data: accountData } = useSWR<FundAccountsResponse>("/api/accounting/accounts", apiGet, { shouldRetryOnError: false });
  const { data: headData } = useSWR<LedgerHeadsResponse>("/api/accounting/heads", apiGet, { shouldRetryOnError: false });
  const accounts = (accountData?.accounts ?? []).filter(a => a.isActive || a.id === form.incomeAccountId);
  const heads = (headData?.heads ?? []).filter(h => h.type === "INCOME" && (h.isActive || h.id === form.incomeHeadId));
  const [saving, setSaving] = useState(false);
  const g = data?.gateway;

  useEffect(() => {
    if (g) setForm({ enabled: g.enabled, sandbox: g.sandbox, apiKey: "", liveUrl: g.liveUrl, incomeAccountId: g.incomeAccountId, incomeHeadId: g.incomeHeadId, methods: g.methods });
    if (g) setRates(Object.fromEntries(g.methods.map(m => [m.id, String(m.rate)])));
  }, [g]);

  const rateOf = (id: string) => Number(rates[id] ?? "");
  const badRate = (id: string) => !(rateOf(id) >= 0 && rateOf(id) <= PAY_METHOD_LIMITS.maxRate) || (rates[id] ?? "").trim() === "";
  const addMethod = () => {
    const id = `m${Date.now().toString(36)}`;
    setForm(f => ({ ...f, methods: [...f.methods, { id, label: "", rate: 0 }] }));
    setRates(r => ({ ...r, [id]: "" }));
  };

  async function save() {
    if (form.methods.some(m => !m.label.trim() || badRate(m.id))) return onError(`Give every payment method a name and a charge from 0 to ${PAY_METHOD_LIMITS.maxRate}%.`);
    setSaving(true);
    try {
      const res = await apiPut<GatewaySettingsResponse>("/api/admin/payment-gateway", {
        ...form,
        methods: form.methods.map(m => ({ ...m, label: m.label.trim(), rate: rateOf(m.id) })),
        apiKey: form.apiKey || undefined,
      });
      await mutate(res, { revalidate: false });
      setForm(f => ({ ...f, apiKey: "" }));
      onSaved(res.caughtUp ? `Saved. ${res.caughtUp} earlier online payment${res.caughtUp === 1 ? " was" : "s were"} added to the accounts.` : "Online payment settings saved");
    } catch (err) {
      onError(errorMessage(err, "Could not save online payment settings"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      <CardHeader
        title="Online payment (Moneybag)"
        subheader="Get the merchant API key from your Moneybag account. Sandbox and live keys are different."
        action={
          g && (
            <Chip
              size="small"
              color={g.enabled && g.hasKey ? "success" : "default"}
              label={g.enabled && g.hasKey ? (g.sandbox ? "On · sandbox (test)" : "On · live") : "Off"}
              sx={{ mt: 1, mr: 1 }}
            />
          )
        }
      />
      <CardContent>
        {isLoading ? (
          <CircularProgress size={24} />
        ) : (
          <Stack spacing={2}>
            {!g?.enabled && (
              <Alert severity="warning">While online payment is off, the registration form can&apos;t take new applications.</Alert>
            )}
            {g?.keyUnreadable && (
              <Alert severity="error">The saved API key can no longer be read (the server secret changed). Enter it again.</Alert>
            )}
            <TextField
              label="Moneybag API key"
              type="password"
              value={form.apiKey}
              onChange={e => setForm(f => ({ ...f, apiKey: e.target.value }))}
              fullWidth
              autoComplete="new-password"
              placeholder={g?.hasKey ? "•••••••• (saved)" : ""}
              InputLabelProps={{ shrink: Boolean(g?.hasKey || form.apiKey) }}
              helperText={g?.hasKey ? "Leave empty to keep the saved key." : "Stored encrypted; it is never shown again."}
            />
            {!form.sandbox && <TextField label="Live API address" value={form.liveUrl} onChange={e => setForm(f => ({ ...f, liveUrl: e.target.value.trim() }))} fullWidth placeholder="https://api.moneybag.com.bd" helperText="Change only if Moneybag gave you a different address with your live key." />}
            <Stack direction={{ xs: "column", sm: "row" }} spacing={3}>
              <FormControlLabel
                control={<Switch checked={form.sandbox} onChange={e => setForm(f => ({ ...f, sandbox: e.target.checked }))} />}
                label="Sandbox (test: no real money, nothing goes into the accounts)"
              />
              <FormControlLabel
                control={<Switch checked={form.enabled} onChange={e => setForm(f => ({ ...f, enabled: e.target.checked }))} />}
                label="Take payments online"
              />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                select
                label="Record online payments into"
                required={!form.sandbox}
                value={form.incomeAccountId ?? ""}
                onChange={e => setForm(f => ({ ...f, incomeAccountId: e.target.value === "" ? null : Number(e.target.value) }))}
                fullWidth
                helperText={
                  form.incomeAccountId
                    ? "Every online payment (fees and payment pages) is added to the accounts as income automatically."
                    : form.sandbox ? "Not needed for sandbox tests. Required before going live." : "Required. Choose the bank or cash account the gateway pays into."
                }
              >
                <MenuItem value="" disabled>
                  Choose an account
                </MenuItem>
                {accounts.map(a => (
                  <MenuItem key={a.id} value={a.id}>
                    {a.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Income head for membership fees"
                helperText="Payment pages use a head named after their category."
                value={form.incomeHeadId ?? ""}
                onChange={e => setForm(f => ({ ...f, incomeHeadId: e.target.value === "" ? null : Number(e.target.value) }))}
                fullWidth
                disabled={!form.incomeAccountId}
              >
                <MenuItem value="">Membership Fee (default)</MenuItem>
                {heads.map(h => (
                  <MenuItem key={h.id} value={h.id}>
                    {h.name}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            <Stack spacing={1.5}>
              <div>
                <Typography variant="subtitle2">Gateway charge, paid by the payer</Typography>
                <Typography variant="body2" color="text.secondary">
                  Add each way of paying with the percentage Moneybag keeps for it. The payer chooses one and sees only the total; you receive the full price. Leave empty to add nothing.
                </Typography>
              </div>
              {form.methods.map(m => (
                <Stack key={m.id} direction="row" spacing={1.5} alignItems="flex-start">
                  <TextField
                    size="small"
                    label="Payment method"
                    placeholder="bKash, Nagad, Rocket"
                    value={m.label}
                    onChange={e => setForm(f => ({ ...f, methods: f.methods.map(x => (x.id === m.id ? { ...x, label: e.target.value } : x)) }))}
                    inputProps={{ maxLength: 40 }}
                    sx={{ flex: 1 }}
                  />
                  <TextField
                    size="small"
                    label="Charge"
                    value={rates[m.id] ?? ""}
                    onChange={e => setRates(r => ({ ...r, [m.id]: e.target.value.replace(/[^0-9.]/g, "") }))}
                    error={(rates[m.id] ?? "") !== "" && badRate(m.id)}
                    helperText={badRate(m.id) ? " " : `BDT 1,000 becomes ${totalWithCharge(1000, rateOf(m.id)).toLocaleString("en-IN")}`}
                    inputProps={{ inputMode: "decimal" }}
                    InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }}
                    sx={{ width: 190 }}
                  />
                  <IconButton aria-label={`Remove ${m.label || "payment method"}`} onClick={() => setForm(f => ({ ...f, methods: f.methods.filter(x => x.id !== m.id) }))}>
                    <DeleteOutlineRounded />
                  </IconButton>
                </Stack>
              ))}
              {form.methods.length < PAY_METHOD_LIMITS.count && (
                <div>
                  <Button type="button" size="small" startIcon={<AddRounded />} onClick={addMethod}>
                    Add a payment method
                  </Button>
                </div>
              )}
            </Stack>
            <div>
              <Button type="button" variant="contained" startIcon={<SaveIcon />} onClick={save} disabled={saving}>
                {saving ? "Saving…" : "Save online payment"}
              </Button>
            </div>
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}
