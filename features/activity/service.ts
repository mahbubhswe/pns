// Reading the activity log for the dashboard. Entries are written by
// lib/server/activity (from `route()`), never from here.
import { prisma } from "@/lib/prisma";
import type { ActivityLog, Prisma } from "@/lib/generated/prisma";
import type { ActivityDto, ActivityListResponse } from "@/types/api";
import type { ListActivityInput } from "./schema";

const PAGE = 50;

/** "status: approved, name: Karim" from what was sent; null when nothing useful. */
function changesText(detail: Prisma.JsonValue | null): string | null {
  const sent = detail && typeof detail === "object" && !Array.isArray(detail) ? (detail as Record<string, unknown>).sent : null;
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return null;
  const parts = Object.entries(sent as Record<string, unknown>)
    .filter(([, v]) => v !== null && v !== "" && v !== "(hidden)" && typeof v !== "object")
    .slice(0, 6)
    .map(([k, v]) => `${k}: ${String(v).slice(0, 60)}`);
  return parts.length ? parts.join(", ") : null;
}

function toDto(x: ActivityLog): ActivityDto {
  const detail = x.detail && typeof x.detail === "object" && !Array.isArray(x.detail) ? (x.detail as Record<string, unknown>) : null;
  return {
    id: x.id,
    at: x.createdAt.toISOString(),
    category: x.category,
    summary: x.summary,
    actorType: x.actorType,
    actorName: x.actorName,
    viaName: x.viaName,
    targetName: x.targetName ?? (x.targetId ? `#${x.targetId}` : null),
    ok: x.ok,
    changes: changesText(x.detail),
    error: detail && detail.error != null ? String(detail.error) : null,
    ip: x.ip,
  };
}

export async function listActivity(input: ListActivityInput): Promise<ActivityListResponse> {
  const contains = input.q ? { contains: input.q, mode: "insensitive" as const } : null;
  const where: Prisma.ActivityLogWhereInput = {
    ...(input.category ? { category: input.category } : {}),
    ...(input.before ? { id: { lt: input.before } } : {}),
    ...(contains ? { OR: [{ actorName: contains }, { targetName: contains }, { summary: contains }, { viaName: contains }] } : {}),
  };
  const rows = await prisma.activityLog.findMany({ where, orderBy: { id: "desc" }, take: PAGE + 1 });
  return { items: rows.slice(0, PAGE).map(toDto), more: rows.length > PAGE };
}
