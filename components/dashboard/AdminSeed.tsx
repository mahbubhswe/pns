"use client";

// Hands the signed-in staff member (loaded on the server) to useAdmin(), so the
// sidebar and the page are drawn at once instead of waiting for /api/admin/me.
import React from "react";
import { SWRConfig } from "swr";
import type { AdminMeDto } from "@/types/api";

export default function AdminSeed({ admin, children }: { admin: AdminMeDto; children: React.ReactNode }) {
  return <SWRConfig value={{ fallback: { "/api/admin/me": admin } }}>{children}</SWRConfig>;
}
