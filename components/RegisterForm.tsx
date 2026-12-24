"use client";

import React, { useEffect, useMemo, useState } from "react";
import { choosePayMethod } from "@/lib/payChoice";
import {
  Alert,
  Avatar,
  Backdrop,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Checkbox,
  CircularProgress,
  Container,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  FormHelperText,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  TextField,
  Typography,
  Chip,
  Autocomplete,
  Radio,
  RadioGroup,
} from "@mui/material";
import Link from "next/link";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import CloseIcon from "@mui/icons-material/Close";
import AccountCircleIcon from "@mui/icons-material/AccountCircle";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import ImageIcon from "@mui/icons-material/Image";
import axios from "axios";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import ApplicationReview, { FileThumb, type ReviewSection } from "@/components/register/ApplicationReview";
import { MAX_OWNERS, MEMBER_TYPE_LABELS, OWNER_RELATIONS, isValidNid, nocRequired, normalizePnsId, type MemberType } from "@/lib/shared/membership";
import { shrinkImage, tooBigMessage } from "@/components/register/shrink";
import { DEFAULT_SITE_SETTINGS, visibleHomeSections, type SiteSettings } from "@/lib/shared/settings";
import PublicHeader from "@/components/PublicHeader";
import { publicCards } from "@/components/home/parts";
import { SceneStage } from "@/components/AuthShell";

// 🔢 Types

type FormState = {
  // Membership type (asked first)
  membershipType: MemberType;
  relationToOwner: string; // Associate only
  ownerPnsId: string; // Associate only

  // Plot info
  sectorNumber: string;
  roadNumber: string;
  plotNumber: string;
  plotSize: string;
  numberOfOwners: string;

  // Ownership proof
  ownershipProofType: "MUTATION_PAPER" | "BDS_KHATIAN";
  ownershipProofFile: File | null;
  /** No-objection certificate: associates, or plots with more than one owner. */
  nocFile: File | null;

  // Owner info
  ownerNameEnglish: string;
  ownerNameBangla: string;
  contactNumber: string;
  nidNumber: string;
  occupation: string;
  presentAddress: string;
  permanentAddress: string;
  email: string;
  ownerPhoto: File | null;
  nidFile: File | null;

  // 🔑 New field
  password: string;

  // Consent
  agreeDataUse: boolean;
};

const initialState: FormState = {
  membershipType: "GENERAL",
  relationToOwner: "",
  ownerPnsId: "",
  sectorNumber: "",
  roadNumber: "",
  plotNumber: "",
  plotSize: "",
  numberOfOwners: "1",
  ownershipProofType: "BDS_KHATIAN",
  ownershipProofFile: null,
  nocFile: null,
  ownerNameEnglish: "",
  ownerNameBangla: "",
  contactNumber: "",
  nidNumber: "",
  occupation: "",
  presentAddress: "",
  permanentAddress: "",
  email: "",
  ownerPhoto: null,
  nidFile: null,
  password: "",
  agreeDataUse: false,
};

// ---------- Helpers ----------
const TEN_MB = 10 * 1024 * 1024;
const isPdf = (f: File | null) => !!f && f.type === "application/pdf";
const isImage = (f: File | null) => !!f && f.type.startsWith("image/");
const nonEmpty = (s: string) => !!s && s.trim().length > 0;
const emailOk = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const phoneOk = (s: string) => /^[0-9+\-\s]{11,}$/.test(s);
const nidOk = (s: string) => isValidNid(s);
function validateSize(f: File | null) {
  if (!f) return true;
  return f.size <= TEN_MB;
}

// ---------- Layout helpers (TOP-LEVEL!) ----------
type RowProps = { gap?: number; children: React.ReactNode };
const Row: React.FC<RowProps> = ({ children, gap = 2 }) => (
  <Box
    sx={{ display: "flex", flexWrap: "wrap", gap, alignItems: "flex-start" }}
  >
    {children}
  </Box>
);

type ColProps = { basis?: number; children: React.ReactNode };
const Col: React.FC<ColProps> = ({ children, basis = 280 }) => (
  <Box sx={{ flex: `1 1 ${basis}px`, minWidth: basis }}>{children}</Box>
);

// ---------- FilePicker with thumbnail + preview ----------
function FilePicker({
  label,
  onChange,
  accept = "image/*,application/pdf",
  helper,
  required,
  file,
  errorText,
}: {
  label: string;
  accept?: string;
  onChange: (f: File | null) => void;
  helper?: string;
  required?: boolean;
  file: File | null;
  errorText?: string;
}) {
  return (
    // minWidth 0: a long file name is cut with "…" instead of widening the row.
    <Box sx={{ minWidth: 0, width: "100%" }}>
      <Button component="label" variant="outlined" startIcon={<UploadFileIcon />} fullWidth size="small" sx={{ justifyContent: "flex-start" }}>
        {file ? "Change file" : label}
        <input
          type="file"
          hidden
          accept={accept}
          onChange={e => {
            onChange(e.target.files?.[0] || null);
            e.currentTarget.value = "";
          }}
        />
      </Button>
      {file && (
        <Box sx={{ mt: 1 }}>
          <FileThumb label={label.replace(/^Upload\s+/i, "")} file={file} />
        </Box>
      )}
      {(helper || errorText) && (
        <FormHelperText error={!!errorText} sx={{ ml: 1, mt: 0.5 }}>
          {required ? "* " : ""}
          {errorText || helper}
        </FormHelperText>
      )}
    </Box>
  );
}

// ---------- Labels for error summary ----------
type Key = keyof FormState;
const LABELS: Record<Key, string> = {
  membershipType: "Membership type",
  relationToOwner: "Relation with the plot owner",
  ownerPnsId: "PNS ID of the plot owner",
  sectorNumber: "Sector number",
  roadNumber: "Road number",
  plotNumber: "Plot number",
  plotSize: "Plot size",
  ownershipProofType: "Document type",
  ownershipProofFile: "Ownership proof file",
  numberOfOwners: "Number of owners",
  nocFile: "NOC",
  ownerNameEnglish: "Owner name (English)",
  ownerNameBangla: "Owner name (Bangla)",
  contactNumber: "Contact number",
  nidNumber: "NID number",
  occupation: "Current occupation",
  presentAddress: "Present address",
  permanentAddress: "Permanent address",
  email: "Email address",
  ownerPhoto: "Owner photo",
  nidFile: "NID photo",
  agreeDataUse: "Consent to data use",
  password: "Password",
};

// ---------- Validation helpers (per-field + all) ----------
function validateField(key: Key, v: FormState): string | undefined {
  switch (key) {
    case "relationToOwner":
    case "ownerPnsId":
      if (v.membershipType === "ASSOCIATE" && !nonEmpty(v[key])) return `${LABELS[key]} is required`;
      if (key === "ownerPnsId" && v.membershipType === "ASSOCIATE" && !normalizePnsId(v.ownerPnsId)) return "Enter it like P00012";
      return;
    case "numberOfOwners": {
      const n = Number(v.numberOfOwners);
      if (!Number.isInteger(n) || n < 1 || n > MAX_OWNERS) return `Enter a number from 1 to ${MAX_OWNERS}`;
      return;
    }
    case "nocFile":
      if (!nocRequired(v.membershipType, Number(v.numberOfOwners) || 1)) return;
      if (!v.nocFile) return "The NOC is required";
      if (!validateSize(v.nocFile)) return "NOC must be within 10MB";
      if (!isImage(v.nocFile) && !isPdf(v.nocFile)) return "NOC must be an image or PDF file";
      return;
    case "nidFile":
      if (!v.nidFile) return "A photo of the NID card is required";
      if (!validateSize(v.nidFile)) return "NID photo must be within 10MB";
      if (!isImage(v.nidFile) && !isPdf(v.nidFile)) return "NID must be an image or PDF file";
      return;
    case "sectorNumber":
      if (!nonEmpty(v.sectorNumber)) return "Sector number is required";
      return;
    case "roadNumber":
      if (!nonEmpty(v.roadNumber)) return "Road number is required";
      return;
    case "plotNumber":
      if (!nonEmpty(v.plotNumber)) return "Plot number is required";
      return;
    case "plotSize":
      if (!nonEmpty(v.plotSize)) return "Plot size is required";
      const num = parseFloat(v.plotSize);
      if (isNaN(num) || num <= 0)
        return "Plot size must be a number greater than 0";
      if (num < 3) return "Plot size must be at least 3 Katha";
      return;
    case "ownerNameEnglish":
    case "ownerNameBangla":
    case "occupation":
    case "presentAddress":
      if (!nonEmpty((v as any)[key])) return `${LABELS[key]} is required`;
      return;
    case "password":
      if (!nonEmpty(v.password) || v.password.length < 8)
        return "Password must be at least 8 characters";
      return;
    case "permanentAddress":
      if (!nonEmpty((v as any)[key])) return `${LABELS[key]} is required`;
      return;
    case "contactNumber":
      if (!nonEmpty(v.contactNumber) || !phoneOk(v.contactNumber))
        return "Enter a valid phone number";
      return;
    case "nidNumber":
      if (!nonEmpty(v.nidNumber) || !nidOk(v.nidNumber))
        return "NID must be 10 (Smart Card), 13 or 17 digits";
      return;
    case "email":
      if (!nonEmpty(v.email) || !emailOk(v.email))
        return "Enter a valid email address";
      return;
    case "ownershipProofFile":
      if (!v.ownershipProofFile) return "Ownership proof file is required";
      if (!validateSize(v.ownershipProofFile))
        return "Ownership proof must be ≤ 10MB";
      return;
    case "ownerPhoto":
      if (!v.ownerPhoto) return "Owner photo is required";
      if (!validateSize(v.ownerPhoto)) return "Photo must be within 10MB";
      if (!isImage(v.ownerPhoto) && !isPdf(v.ownerPhoto))
        return "Photo must be an image or PDF file";
      return;
    case "agreeDataUse":
      if (!v.agreeDataUse) return "You must agree to the data use notice";
      return;
    case "ownershipProofType":
      // Always valid as they have defaults, but we keep for completeness
      if (!v[key]) return `${LABELS[key]} is required`;
      return;
    default:
      return;
  }
}

const ALL_KEYS: Key[] = [
  "relationToOwner",
  "ownerPnsId",
  "sectorNumber",
  "roadNumber",
  "plotNumber",
  "plotSize",
  "numberOfOwners",
  "ownershipProofType",
  "ownershipProofFile",
  "nocFile",
  "ownerNameEnglish",
  "ownerNameBangla",
  "contactNumber",
  "nidNumber",
  "occupation",
  "presentAddress",
  "permanentAddress",
  "email",
  "ownerPhoto",
  "nidFile",
  "agreeDataUse",
  "password",
];

function validateAll(v: FormState): Partial<Record<Key, string>> {
  const e: Partial<Record<Key, string>> = {};
  for (const k of ALL_KEYS) {
    const msg = validateField(k, v);
    if (msg) e[k] = msg;
  }
  return e;
}

export default function PnsMembershipForm({
  settings = DEFAULT_SITE_SETTINGS,
  paymentReady = true,
}: {
  /** False while online payment is switched off: applications can't be submitted. */
  paymentReady?: boolean;
  /** Admin-editable site settings (fees, payment details), loaded server-side. */
  settings?: SiteSettings;
}) {
  // 🧾 Fees come from the database (dashboard → Site settings → Payment).
  const FEES = { GENERAL: settings.payment.feeBkash, ASSOCIATE: settings.payment.feeBkashAssociate } as const;
  const SITE_NAME = settings.site.name;
  const registrationOpen = settings.registration.open && paymentReady;

  const [v, setV] = useState<FormState>(initialState);
  const FEE = FEES[v.membershipType]; // BDT
  const isAssociate = v.membershipType === "ASSOCIATE";
  const needsNoc = nocRequired(v.membershipType, Number(v.numberOfOwners) || 1);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [applicationRef, setApplicationRef] = useState<string | null>(null);
  // After a successful submit: the payment page, opened after a 3-second pause so the message can be read.
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(3);
  useEffect(() => {
    if (!paymentUrl) return;
    if (countdown <= 0) {
      window.location.assign(paymentUrl);
      return;
    }
    const t = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [paymentUrl, countdown]);
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<Key, boolean>>>({});
  const [submittedOnce, setSubmittedOnce] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [locked, setLocked] = useState(false);
  const [showGuidelinePreview, setShowGuidelinePreview] = useState(false);
  const [templatePreviewUrl, setTemplatePreviewUrl] = useState<string | null>(
    null
  );
  const [loadingTemplatePreview, setLoadingTemplatePreview] = useState(false);
  const [templatePreviewError, setTemplatePreviewError] = useState<
    string | null
  >(null);
  // const [doneId, setDoneId] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    open: boolean;
    msg: string;
    sev: "success" | "error" | "info" | "warning";
  }>({ open: false, msg: "", sev: "success" });


  // ---- unified setters for live validation ----
  function markTouched<K extends Key>(key: K) {
    setTouched(t => ({ ...t, [key]: true }));
    setErrors(prev => ({ ...prev, [key]: validateField(key, v) }));
  }

  function setField<K extends Key>(key: K, value: FormState[K]) {
    const next = { ...v, [key]: value } as FormState;
    setV(next);
    setTouched(t => ({ ...t, [key]: true }));
    // Dependent fields (associate details) are revalidated when the type changes.
    if (key === "membershipType") {
      setErrors(validateAll(next));
    } else {
      const msg = validateField(key, next);
      setErrors(e => ({ ...e, [key]: msg }));
    }
  }

  // Ready to review when every field validates (same rules as the error summary).
  const canSubmit = useMemo(() => Object.keys(validateAll(v)).length === 0, [v]);

  // Live “why disabled” reasons
  const liveErrors = validateAll(v);
  const blocking = Object.entries(liveErrors).filter(([, msg]) => !!msg) as [
    Key,
    string
  ][];

  // 👉 Build FormData for API
  function toFormData(data: FormState): FormData {
    const fd = new FormData();
    fd.append("password", data.password.trim());
    fd.append("membershipType", data.membershipType);
    if (data.membershipType === "ASSOCIATE") {
      fd.append("relationToOwner", data.relationToOwner.trim());
      fd.append("ownerPnsId", normalizePnsId(data.ownerPnsId) ?? data.ownerPnsId.trim());
    }

    // Simple fields
    fd.append("sectorNumber", data.sectorNumber.trim());
    fd.append("roadNumber", data.roadNumber.trim());
    fd.append("plotNumber", data.plotNumber.trim());
    fd.append("plotSize", data.plotSize.trim());
    fd.append("numberOfOwners", String(Number(data.numberOfOwners) || 1));

    fd.append("ownershipProofType", data.ownershipProofType);
    fd.append("ownerNameEnglish", data.ownerNameEnglish.trim());
    fd.append("ownerNameBangla", data.ownerNameBangla.trim());
    fd.append("contactNumber", data.contactNumber.trim());
    fd.append("nidNumber", data.nidNumber.replace(/[\s-]/g, ""));
    fd.append("occupation", data.occupation.trim());
    fd.append("presentAddress", data.presentAddress.trim());
    fd.append("permanentAddress", data.permanentAddress.trim());
    fd.append("email", data.email.trim());

    // Files
    if (data.ownershipProofFile)
      fd.append("ownershipProofFile", data.ownershipProofFile);
    if (data.ownerPhoto) fd.append("ownerPhoto", data.ownerPhoto);
    if (data.nidFile) fd.append("nidFile", data.nidFile);
    if (data.nocFile && nocRequired(data.membershipType, Number(data.numberOfOwners) || 1)) fd.append("nocFile", data.nocFile);

    // Extras (the fee itself is decided server-side from site settings)
    fd.append("agreeDataUse", String(data.agreeDataUse));

    return fd;
  }

  function validateBeforeSubmit(): boolean {
    const e = validateAll(v);
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!registrationOpen) {
      setToast({ open: true, msg: settings.registration.open ? "Online payment is not set up yet. Please try again later." : settings.registration.closedMessage, sev: "error" });
      return;
    }
    setSubmittedOnce(true);

    if (!validateBeforeSubmit()) {
      setToast({
        open: true,
        msg: "Please fix the highlighted fields.",
        sev: "error",
      });
      return;
    }

    if (locked) {
      return;
    }
    // Show everything for a final check; the actual POST happens on "Confirm & submit".
    setReviewOpen(true);
  }

  async function confirmSubmit() {
    if (locked || submitting) return;
    try {
      setSubmitting(true);
      // Photos are made smaller first: the host refuses requests over about 4.5 MB.
      const noc = needsNoc ? v.nocFile : null;
      const [ownershipProofFile, ownerPhoto, nidFile, nocFile] = await Promise.all([v.ownershipProofFile, v.ownerPhoto, v.nidFile, noc].map(f => (f ? shrinkImage(f) : null)));
      const tooBig = tooBigMessage([ownershipProofFile, ownerPhoto, nidFile, nocFile]);
      if (tooBig) {
        setReviewOpen(false);
        setToast({ open: true, msg: tooBig, sev: "error" });
        return;
      }
      const formData = toFormData({ ...v, ownershipProofFile, ownerPhoto, nidFile, nocFile });
      // How they will pay (the gateway charge is inside the total shown), asked before anything is sent.
      setReviewOpen(false);
      const how = await choosePayMethod(FEE);
      if (!how) return setReviewOpen(true);
      if (how.method) formData.append("payMethod", how.method);

      const res = await axios.post("/api/auth/register", formData, {
        timeout: 60_000,
      });

      const data = res.data ?? {};
      setApplicationRef(data.applicationRef || null);
      setReviewOpen(false);
      if (data.paymentUrl) {
        // Registration is saved: say so clearly, then go to the payment gateway after a short countdown.
        setPaymentUrl(data.paymentUrl);
      } else {
        setToast({ open: true, msg: data.message || "Submitted successfully.", sev: "success" });
      }

      setErrors({});
      setTouched({});
      setSubmittedOnce(true);
      setLocked(true);
    } catch (err: unknown) {
      // Always a plain sentence: the host's own errors (e.g. "too large") carry an object, not text,
      // and showing an object on the page crashes it.
      const msg = ((): string => {
        const text = (x: unknown): string => (typeof x === "string" ? x.trim() : "");
        if (axios.isAxiosError(err)) {
          if (err.response?.status === 413) return "Your documents are too large to send. Please upload smaller files (under 4 MB together).";
          const d = err.response?.data as { message?: unknown; error?: unknown } | string | undefined;
          if (typeof d === "string") return d.length < 300 && !d.includes("<") ? d : "Could not submit the application. Please try again.";
          const nested = d?.error && typeof d.error === "object" ? text((d.error as { message?: unknown }).message) : "";
          return text(d?.message) || text(d?.error) || nested || (err.code === "ECONNABORTED" ? "The upload took too long. Please check your connection and try again." : err.message) || "Could not submit the application. Please try again.";
        }
        return err instanceof Error && err.message ? err.message : "Could not submit the application. Please try again.";
      })();

      console.error(err);
      setToast({ open: true, msg, sev: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  const PROOF_LABEL: Record<FormState["ownershipProofType"], string> = {
    BDS_KHATIAN: "BDS Khatian",
    MUTATION_PAPER: "Mutation paper (RAJUK/AC land)",
  };
  const reviewSections: ReviewSection[] = [
    {
      title: "Membership",
      rows: [
        ["Type", MEMBER_TYPE_LABELS[v.membershipType].label],
        ...(isAssociate
          ? ([
              ["Relation with the plot owner", v.relationToOwner],
              ["PNS ID of the plot owner", v.ownerPnsId],
            ] as Array<[string, string]>)
          : []),
      ],
    },
    {
      title: "Plot",
      rows: [
        ["Sector / Road / Plot", `${v.sectorNumber} / ${v.roadNumber} / ${v.plotNumber}`],
        ["Plot size", v.plotSize ? `${v.plotSize} Katha` : ""],
        ["Number of owners", v.numberOfOwners],
        ["Ownership proof", PROOF_LABEL[v.ownershipProofType]],
      ],
    },
    {
      title: isAssociate ? "Applicant" : "Plot owner",
      rows: [
        ["Name (English)", v.ownerNameEnglish],
        ["নাম (বাংলা)", v.ownerNameBangla],
        ["Contact number", v.contactNumber],
        ["NID number", v.nidNumber],
        ["Current occupation", v.occupation],
        ["Email", v.email],
        ["Present address", v.presentAddress],
        ["Permanent address", v.permanentAddress],
      ],
    },
    {
      title: "Payment",
      rows: [
        ["Membership fee", `BDT ${FEE.toLocaleString("en-IN")}`],
        ["How", "Online, right after you submit (bKash, Nagad, Rocket or card)"],
      ],
    },
  ];

  const paymentInfo = (
    <Box sx={{ borderRadius: 2, p: 2 }}>
      <Typography variant="h6" sx={{ fontWeight: 700 }}>
        Membership Registration Fee
      </Typography>
      <Typography variant="body2">
        {MEMBER_TYPE_LABELS[v.membershipType].label} membership: BDT {FEE.toLocaleString("en-IN")}, paid online after you submit — bKash, Nagad, Rocket or card.
      </Typography>
    </Box>
  );

  // Helper to show error only when touched or after first submit attempt
  const handleGuidelinePreview = async () => {
    const isMobile = (() => {
      if (typeof navigator === "undefined") return false;
      const ua = navigator.userAgent || "";
      const isTouchMac =
        ua.includes("Macintosh") && (navigator.maxTouchPoints || 0) > 1;
      return (
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
          ua
        ) || isTouchMac
      );
    })();

    setTemplatePreviewError(null);
    setLoadingTemplatePreview(true);
    try {
      const res = await fetch("/api/previews/latest", { cache: "no-store" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || "Failed to load preview");
      }
      const data = await res.json();
      const nextUrl = `${data.url}?v=${Date.now()}`;
      setTemplatePreviewUrl(nextUrl);

      if (isMobile && typeof window !== "undefined") {
        setShowGuidelinePreview(false);
        window.open(nextUrl, "_blank", "noopener,noreferrer");
        return;
      }

      setShowGuidelinePreview(true);
    } catch (error) {
      setTemplatePreviewUrl(null);
      setTemplatePreviewError((error as Error).message);
      setShowGuidelinePreview(true);
    } finally {
      setLoadingTemplatePreview(false);
    }
  };

  const showErr = (key: Key) =>
    !!errors[key] && (touched[key] || submittedOnce) ? errors[key] : "";

  return (
    <>
      <PublicHeader site={settings.site} registrationOpen={registrationOpen} sections={visibleHomeSections(settings)} />
      {!registrationOpen && (
        <Alert severity="warning" sx={{ borderRadius: 0, justifyContent: "center" }}>
          {settings.registration.open ? "Online payment is not set up yet, so applications can't be submitted right now. Please check back soon." : settings.registration.closedMessage}
        </Alert>
      )}
      {/* 🔹 Hero with a living neighbourhood scene */}
      <Box sx={{ position: "relative", overflow: "hidden", minHeight: { xs: 280, md: 340 }, display: "flex", alignItems: "flex-end", color: "#fff", bgcolor: "#0B1A14" }}>
        <Box sx={{ position: "absolute", inset: 0 }}>
          <SceneStage index={3} />
        </Box>
        <Box sx={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, rgba(8,20,16,.88) 0%, rgba(8,20,16,.55) 55%, rgba(8,20,16,.1) 100%)" }} />
        <Container maxWidth="lg" sx={{ position: "relative", py: { xs: 4, md: 6 } }}>
          <Typography variant="overline" sx={{ color: "#F4A62A" }}>
            Membership application · সদস্যপদের আবেদন
          </Typography>
          <Typography variant="h3" sx={{ fontSize: { xs: 30, md: 44 }, mt: 0.5 }}>
            Join {SITE_NAME}
          </Typography>
          <Typography sx={{ opacity: 0.9, mt: 1, maxWidth: 640 }}>
            Fill in your plot and owner details and upload your documents, then pay the fee online. Your application PDF arrives by email once the payment is done.
          </Typography>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 2.5 }}>
            {[`General: BDT ${FEES.GENERAL.toLocaleString("en-IN")}`, `Associate: BDT ${FEES.ASSOCIATE.toLocaleString("en-IN")}`, "Pay online"].map(label => (
              <Chip key={label} label={label} sx={{ bgcolor: "rgba(255,255,255,.14)", color: "#fff", border: "1px solid rgba(255,255,255,.3)", backdropFilter: "blur(6px)", fontWeight: 700 }} />
            ))}
          </Stack>
        </Container>
      </Box>

      <Container maxWidth="lg" sx={{ mt: 3 }}>
        <Stack spacing={2}>
          <Alert
            severity="info"
            action={
              <Button component={Link} href="/auth/login" size="small" color="inherit" startIcon={<AccountCircleIcon fontSize="small" />}>
                Login
              </Button>
            }
          >
            Fields marked * are required. Already applied? Sign in to check your status.
          </Alert>
        </Stack>
      </Container>

      {/* 🔹 Main form */}
      <Container maxWidth="lg" sx={theme => ({ pt: 2, pb: { xs: 4, md: 6 }, ...publicCards(theme.palette.mode === "dark") })}>
        <Box
          component="form"
          noValidate
          sx={{ position: "relative" }}
          onSubmit={handleSubmit}
        >
          {locked && (
            <Box
              role="status"
              aria-live="polite"
              sx={theme => ({
                // Fixed, so the message is in view wherever the page was scrolled.
                position: "fixed",
                inset: 0,
                zIndex: theme.zIndex.modal + 1,
                backgroundColor:
                  theme.palette.mode === "dark"
                    ? "rgba(15,15,15,0.97)"
                    : "rgba(255,255,255,0.97)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
                gap: 1.5,
                px: 2,
              })}
            >
              <CheckCircleOutlineIcon color="success" sx={{ fontSize: 56 }} />
              {paymentUrl ? (
                // One clear line, then straight to the gateway.
                <Stack direction="row" spacing={1.25} alignItems="center" sx={{ maxWidth: 560 }}>
                  <CircularProgress size={20} sx={{ flexShrink: 0 }} />
                  <Typography variant="h6" fontWeight={700}>
                    Your membership registration is complete. Now redirecting to the payment page…
                  </Typography>
                </Stack>
              ) : (
                <>
                  <Typography variant="h5" fontWeight="bold">
                    Registration complete!
                  </Typography>
                  {applicationRef && (
                    <Box sx={{ my: 1 }}>
                      <Typography variant="body2" color="text.secondary">
                        Your reference number
                      </Typography>
                      <Stack direction="row" spacing={1} alignItems="center" justifyContent="center">
                        <Typography sx={{ fontSize: 30, fontWeight: 900, letterSpacing: 1 }}>{applicationRef}</Typography>
                        <IconButton
                          aria-label="Copy reference number"
                          onClick={() => navigator.clipboard?.writeText(applicationRef).catch(() => {})}
                        >
                          <ContentCopyRounded />
                        </IconButton>
                      </Stack>
                      <Typography variant="body2" color="text.secondary">
                        Keep this number for reference.
                      </Typography>
                    </Box>
                  )}
                  <Button component={Link} href="/track" variant="outlined" sx={{ mt: 1 }}>
                    Track your application
                  </Button>
                </>
              )}
            </Box>
          )}
          <Stack spacing={3} sx={{ opacity: locked ? 0.4 : 1 }}>
            {/* One card for the whole form; each part is a section inside it. */}
            <Card>
              <Stack divider={<Divider flexItem sx={{ mx: { xs: 2, md: 3 } }} />}>
            {/* Membership type (asked first) */}
            <Box component="section">
              <CardHeader title="Type of Membership" subheader="Choose one to begin" />
              <CardContent>
                <RadioGroup
                  row
                  value={v.membershipType}
                  onChange={e => setField("membershipType", e.target.value as MemberType)}
                  sx={{ gap: 2 }}
                >
                  {(["GENERAL", "ASSOCIATE"] as const).map((t, i) => (
                    <Box
                      key={t}
                      sx={{
                        flex: "1 1 260px",
                        p: 1.5,
                        borderRadius: "18px",
                        border: "1px solid",
                        borderColor: v.membershipType === t ? "primary.main" : "divider",
                        boxShadow: v.membershipType === t ? theme => `inset 0 0 0 1px ${theme.palette.primary.main}` : "none",
                        bgcolor: v.membershipType === t ? "action.hover" : "transparent",
                        transition: "border-color .2s ease, background-color .2s ease, box-shadow .2s ease",
                      }}
                    >
                      <FormControlLabel
                        value={t}
                        control={<Radio />}
                        sx={{ alignItems: "flex-start", m: 0, width: "100%" }}
                        label={
                          <Box sx={{ pt: 0.75 }}>
                            <Typography sx={{ fontWeight: 800 }}>
                              {i + 1}. {MEMBER_TYPE_LABELS[t].label}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                              {MEMBER_TYPE_LABELS[t].hint}
                            </Typography>
                            <Typography variant="caption" sx={{ fontWeight: 700 }}>
                              Fee: BDT {FEES[t].toLocaleString("en-IN")}
                            </Typography>
                          </Box>
                        }
                      />
                    </Box>
                  ))}
                </RadioGroup>

                {isAssociate && (
                  <Row gap={2}>
                    <Box sx={{ width: "100%", mt: 2 }} />
                    <Col>
                      <Autocomplete
                        freeSolo
                        options={OWNER_RELATIONS}
                        value={v.relationToOwner}
                        onInputChange={(_, val) => setField("relationToOwner", val)}
                        renderInput={params => (
                          <TextField
                            {...params}
                            size="small"
                            required
                            label="Relation with the plot owner"
                            placeholder="e.g. Spouse, Son, Daughter"
                            onBlur={() => markTouched("relationToOwner")}
                            error={!!showErr("relationToOwner")}
                            helperText={showErr("relationToOwner")}
                          />
                        )}
                      />
                    </Col>
                    <Col>
                      <TextField
                        size="small"
                        required
                        fullWidth
                        label="PNS ID of the plot owner"
                        placeholder="e.g. P00042"
                        value={v.ownerPnsId}
                        onChange={e => setField("ownerPnsId", e.target.value)}
                        onBlur={() => markTouched("ownerPnsId")}
                        error={!!showErr("ownerPnsId")}
                        helperText={showErr("ownerPnsId") || "The plot owner's membership ID"}
                      />
                    </Col>
                  </Row>
                )}
              </CardContent>
            </Box>

            {/* Plot Information */}
            <Box component="section">
              <CardHeader
                title="Plot Information"
                subheader="Sector, Road, Plot, Size"
                action={
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={handleGuidelinePreview}
                    disabled={submitting || loadingTemplatePreview}
                  >
                    Show Guideline
                  </Button>
                }
              />
              <CardContent>
                <Row>
                  <Col>
                    <FormControl fullWidth size="small">
                      <InputLabel id="sector-label">Sector number</InputLabel>
                      <Select
                        labelId="sector-label"
                        label="Sector number"
                        value={v.sectorNumber}
                        onChange={e => setField("sectorNumber", e.target.value)}
                        onBlur={() => markTouched("sectorNumber")}
                        error={!!showErr("sectorNumber")}
                      >
                        {Array.from({ length: 30 }, (_, i) => i + 1).map(
                          num => (
                            <MenuItem key={num} value={String(num)}>
                              {num}
                            </MenuItem>
                          )
                        )}
                      </Select>
                      <FormHelperText error={!!showErr("sectorNumber")}>
                        {showErr("sectorNumber")}
                      </FormHelperText>
                    </FormControl>
                  </Col>
                  <Col>
                    <TextField
                      size="small"
                      required
                      label="Road number"
                      value={v.roadNumber}
                      onChange={e => setField("roadNumber", e.target.value)}
                      onBlur={() => markTouched("roadNumber")}
                      error={!!showErr("roadNumber")}
                      helperText={showErr("roadNumber")}
                      fullWidth
                    />
                  </Col>
                  <Col>
                    <TextField
                      size="small"
                      required
                      label="Plot number"
                      value={v.plotNumber}
                      onChange={e => setField("plotNumber", e.target.value)}
                      onBlur={() => markTouched("plotNumber")}
                      error={!!showErr("plotNumber")}
                      helperText={showErr("plotNumber")}
                      fullWidth
                    />
                  </Col>
                  <Col>
                    <TextField
                      size="small"
                      required
                      label="Plot size"
                      type="number"
                      placeholder="e.g., 3 Katha"
                      value={v.plotSize}
                      onChange={e => setField("plotSize", e.target.value)}
                      onBlur={() => markTouched("plotSize")}
                      error={!!showErr("plotSize")}
                      helperText={showErr("plotSize")}
                      fullWidth
                    />
                  </Col>
                  <Col>
                    <TextField
                      size="small"
                      required
                      label="Number of owners"
                      type="number"
                      inputProps={{ min: 1, max: MAX_OWNERS, step: 1 }}
                      value={v.numberOfOwners}
                      onChange={e => setField("numberOfOwners", e.target.value)}
                      onBlur={() => markTouched("numberOfOwners")}
                      error={!!showErr("numberOfOwners")}
                      helperText={showErr("numberOfOwners") || (Number(v.numberOfOwners) > 1 ? "A NOC from the other owners is needed" : " ")}
                      fullWidth
                    />
                  </Col>
                </Row>
              </CardContent>
            </Box>

            {/* Ownership Proof */}
            <Box component="section">
              <CardHeader
                title="Ownership Proof"
                subheader="Attach exactly ONE document"
              />
              <CardContent>
                <Stack
                  direction={{ xs: "column", md: "row" }}
                  spacing={2}
                  alignItems={{ xs: "stretch", md: "flex-start" }}
                >
                  <FormControl fullWidth size="small" sx={{ flex: 1, minWidth: 0 }}>
                    <InputLabel id="proof-type">Document type</InputLabel>
                    <Select
                      labelId="proof-type"
                      label="Document type"
                      value={v.ownershipProofType}
                      onChange={e =>
                        setField(
                          "ownershipProofType",
                          e.target.value as FormState["ownershipProofType"]
                        )
                      }
                      onBlur={() => markTouched("ownershipProofType")}
                    >
                      <MenuItem value="BDS_KHATIAN">BDS Khatian</MenuItem>
                      <MenuItem value="MUTATION_PAPER">
                        Mutation paper (RAJUK/AC land)
                      </MenuItem>{" "}
                    </Select>
                    <FormHelperText>
                      Select the one you will upload
                    </FormHelperText>
                  </FormControl>

                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <FilePicker
                      required
                      label="Upload ownership proof (PDF/JPG/PNG)"
                      file={v.ownershipProofFile}
                      onChange={f => {
                        // setField already marks touched and validates
                        setField("ownershipProofFile", f);
                      }}
                      helper={"Clear scan or photo. Photos are made smaller automatically; a PDF must be under 4MB."}
                      errorText={showErr("ownershipProofFile")}
                    />
                  </Box>
                </Stack>
                {needsNoc && (
                  <Box sx={{ mt: 2 }}>
                    <FilePicker
                      required
                      label="Upload NOC (PDF/JPG/PNG)"
                      file={v.nocFile}
                      onChange={f => setField("nocFile", f)}
                      helper={isAssociate ? "No-objection certificate from the plot owner." : "No-objection certificate from the other owners."}
                      errorText={showErr("nocFile")}
                    />
                  </Box>
                )}
              </CardContent>
            </Box>

            {/* Owner Info */}
            <Box component="section">
              <CardHeader
                title={isAssociate ? "Applicant’s Information" : "Plot Owner’s Information"}
                subheader={isAssociate ? "Your own details as the associate member" : undefined}
              />
              <CardContent>
                <Row>
                  <Col>
                    <TextField
                      size="small"
                      required
                      label={isAssociate ? "Applicant's name (English) — As in NID" : "Owner's name (English) — As Recorded in the Land Documents"}
                      value={v.ownerNameEnglish}
                      onChange={e =>
                        setField("ownerNameEnglish", e.target.value)
                      }
                      onBlur={() => markTouched("ownerNameEnglish")}
                      error={!!showErr("ownerNameEnglish")}
                      helperText={showErr("ownerNameEnglish")}
                      fullWidth
                    />
                  </Col>
                  <Col>
                    <TextField
                      size="small"
                      required
                      label={isAssociate ? "আবেদনকারীর নাম (বাংলা)" : "মালিকের নাম (বাংলা)"}
                      value={v.ownerNameBangla}
                      onChange={e =>
                        setField("ownerNameBangla", e.target.value)
                      }
                      onBlur={() => markTouched("ownerNameBangla")}
                      error={!!showErr("ownerNameBangla")}
                      helperText={showErr("ownerNameBangla")}
                      fullWidth
                    />
                  </Col>
                  <Col>
                    <TextField
                      size="small"
                      required
                      label="Contact number"
                      type="number"
                      value={v.contactNumber}
                      onChange={e => setField("contactNumber", e.target.value)}
                      onBlur={() => markTouched("contactNumber")}
                      error={!!showErr("contactNumber")}
                      helperText={showErr("contactNumber")}
                      fullWidth
                    />
                  </Col>
                  <Col>
                    <TextField
                      size="small"
                      required
                      label="NID number"
                      inputProps={{ inputMode: "numeric" }}
                      value={v.nidNumber}
                      onChange={e => setField("nidNumber", e.target.value)}
                      onBlur={() => markTouched("nidNumber")}
                      error={!!showErr("nidNumber")}
                      helperText={showErr("nidNumber")}
                      fullWidth
                    />
                  </Col>
                  <Col>
                    <TextField
                      size="small"
                      required
                      label="Current occupation"
                      value={v.occupation}
                      onChange={e => setField("occupation", e.target.value)}
                      onBlur={() => markTouched("occupation")}
                      error={!!showErr("occupation")}
                      helperText={showErr("occupation") || "Last position held if retired"}
                      inputProps={{ maxLength: 150 }}
                      fullWidth
                    />
                  </Col>
                  <Col>
                    <TextField
                      size="small"
                      required
                      type="email"
                      label="Email address"
                      value={v.email}
                      onChange={e => setField("email", e.target.value)}
                      onBlur={() => markTouched("email")}
                      error={!!showErr("email")}
                      helperText={showErr("email")}
                      fullWidth
                    />
                  </Col>
                  <Col>
                    <TextField
                      size="small"
                      required
                      type="password"
                      label="Password"
                      value={v.password}
                      onChange={e => setField("password", e.target.value)}
                      onBlur={() => markTouched("password")}
                      error={!!showErr("password")}
                      helperText={showErr("password")}
                      fullWidth
                    />
                  </Col>

                  <Col>
                    <TextField
                      size="small"
                      required
                      label="Present address"
                      value={v.presentAddress}
                      onChange={e => setField("presentAddress", e.target.value)}
                      onBlur={() => markTouched("presentAddress")}
                      error={!!showErr("presentAddress")}
                      helperText={showErr("presentAddress")}
                      fullWidth
                    />
                  </Col>
                  <Col>
                    <TextField
                      size="small"
                      required
                      label="Permanent address"
                      value={v.permanentAddress}
                      onChange={e =>
                        setField("permanentAddress", e.target.value)
                      }
                      onBlur={() => markTouched("permanentAddress")}
                      error={!!showErr("permanentAddress")}
                      helperText={showErr("permanentAddress")}
                      fullWidth
                    />
                  </Col>
                  <Col>
                    <FilePicker
                      required
                      label={isAssociate ? "Upload applicant's photo (JPG/PNG/PDF)" : "Upload owner's photo (JPG/PNG/PDF)"}
                      accept="image/*,application/pdf"
                      file={v.ownerPhoto}
                      onChange={f => {
                        // setField already marks touched and validates
                        setField("ownerPhoto", f);
                      }}
                      helper={"Passport-style photo as JPG or PNG."}
                      errorText={showErr("ownerPhoto")}
                    />
                  </Col>
                  <Col>
                    <FilePicker
                      required
                      label="Upload NID card photo (JPG/PNG/PDF)"
                      file={v.nidFile}
                      onChange={f => setField("nidFile", f)}
                      helper={"Front side of the NID, clear and readable."}
                      errorText={showErr("nidFile")}
                    />
                  </Col>
                </Row>
              </CardContent>
            </Box>

            {/* Payment */}
            <Box component="section">
              <CardHeader
                title="Payment"
                subheader="Paid online after you submit"
              />
              <CardContent>
                <Stack spacing={2}>
                  {paymentInfo}
                  <Alert severity="info" sx={{ borderRadius: 2 }}>
                    After you review and submit, you&apos;ll go to the secure Moneybag page to pay BDT {FEE.toLocaleString("en-IN")}. Your application is saved first, so if the payment fails you can pay later from Track your application.
                  </Alert>

                  <Divider />

                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={v.agreeDataUse}
                        onChange={e =>
                          setField("agreeDataUse", e.target.checked)
                        }
                        onBlur={() => markTouched("agreeDataUse")}
                      />
                    }
                    label={
                      <Typography variant="body2">
                        I hereby give my consent and acknowledge that my
                        personal data and documents may be used for the purpose
                        of PNS membership registration.
                      </Typography>
                    }
                  />
                  {showErr("agreeDataUse") && (
                    <FormHelperText error sx={{ ml: 1 }}>
                      {showErr("agreeDataUse")}
                    </FormHelperText>
                  )}
                </Stack>
              </CardContent>
            </Box>
              </Stack>
            </Card>

            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={2}
              alignItems="center"
            >
              <Button
                type="submit"
                variant="contained"
                size="medium"
                disabled={submitting || !canSubmit || locked}
                startIcon={<CheckCircleOutlineIcon />}
              >
                {submitting ? "Submitting…" : "Review & Submit"}
              </Button>

              {!canSubmit && (
                <Typography variant="body2" color="text.secondary">
                  {`Complete all required fields to continue. (${blocking.length} issues)`}
                </Typography>
              )}
            </Stack>

            {/* Compact live error summary when disabled */}
            {!canSubmit && blocking.length > 0 && (
              <Alert severity="warning" sx={{ borderRadius: 2 }}>
                <Typography variant="body2" sx={{ mb: 0.5 }}>
                  Please fix the following:
                </Typography>
                <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                  {blocking.slice(0, 5).map(([k, msg]) => (
                    <li key={k}>
                      <Typography variant="body2">
                        <b>{LABELS[k]}:</b> {msg}
                      </Typography>
                    </li>
                  ))}
                </ul>
                {blocking.length > 5 && (
                  <Typography variant="caption" color="text.secondary">
                    +{blocking.length - 5} more…
                  </Typography>
                )}
              </Alert>
            )}
          </Stack>

          <ApplicationReview
            open={reviewOpen}
            submitting={submitting}
            onEdit={() => setReviewOpen(false)}
            onConfirm={confirmSubmit}
            sections={reviewSections}
            files={[
              { label: "Ownership proof", file: v.ownershipProofFile },
              { label: isAssociate ? "Applicant's photo" : "Owner's photo", file: v.ownerPhoto },
              { label: "NID", file: v.nidFile },
              ...(needsNoc ? [{ label: "NOC", file: v.nocFile }] : []),
            ]}
          />

          <Dialog
            open={showGuidelinePreview}
            onClose={() => setShowGuidelinePreview(false)}
            fullWidth
            maxWidth="md"
          >
            <DialogTitle sx={{ pr: 6 }}>
              Preview Uploaded Guideline
              <IconButton
                onClick={() => setShowGuidelinePreview(false)}
                sx={{ position: "absolute", right: 8, top: 8 }}
                aria-label="Close preview"
              >
                <CloseIcon />
              </IconButton>
            </DialogTitle>
            <DialogContent
              dividers
              sx={{
                height: 640,
                display: "flex",
                flexDirection: "column",
                gap: 1,
              }}
            >
              {loadingTemplatePreview && (
                <Stack alignItems="center" spacing={1} sx={{ py: 4 }}>
                  <CircularProgress />
                  <Typography>Loading guideline PDF…</Typography>
                </Stack>
              )}
              {templatePreviewError && (
                <Alert severity="error">{templatePreviewError}</Alert>
              )}
              {templatePreviewUrl && (
                <object
                  data={templatePreviewUrl}
                  type="application/pdf"
                  width="100%"
                  height="100%"
                >
                  <Box p={2}>
                    <Typography>
                      PDF preview is not available in this browser. You can
                      open it in a new tab.
                    </Typography>
                    <Button
                      href={templatePreviewUrl}
                      target="_blank"
                      rel="noopener"
                      sx={{ mt: 1 }}
                    >
                      Open PDF in new tab
                    </Button>
                  </Box>
                </object>
              )}
            </DialogContent>
          </Dialog>

          <Snackbar
            open={toast.open}
            autoHideDuration={4000}
            onClose={() => setToast({ ...toast, open: false })}
            anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
          >
            <Alert
              onClose={() => setToast({ ...toast, open: false })}
              severity={toast.sev}
              variant="filled"
              sx={{ width: "100%" }}
            >
              {toast.msg}
            </Alert>
          </Snackbar>
        </Box>
      </Container>
      <Backdrop
        open={submitting}
        sx={theme => ({
          color: "#fff",
          zIndex: theme.zIndex.drawer + 1200,
          flexDirection: "column",
        })}
      >
        <Stack spacing={1} alignItems="center">
          <CircularProgress color="inherit" />
          <Typography variant="h6" fontWeight="600">
            Submitting your application…
          </Typography>
          <Typography variant="body2" color="inherit">
            Please wait...
          </Typography>
        </Stack>
      </Backdrop>
    </>
  );
}
