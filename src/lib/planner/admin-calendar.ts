import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  ADMIN_CALENDAR_KINDS,
  normalizeStartTime,
  type AdminCalendarItem,
  type AdminCalendarKind,
} from "@/lib/planner/admin-calendar-shared";

export type { AdminCalendarItem, AdminCalendarKind } from "@/lib/planner/admin-calendar-shared";

const ITEM_COLUMNS =
  "id, kind, title, notes, work_date, start_time, remind_at, status, completed_at";

export function isMissingAdminCalendar(error: { message?: string; code?: string } | null) {
  if (!error) return false;
  return /admin_calendar_items|schema cache|42P01|PGRST/i.test(
    `${error.code ?? ""} ${error.message ?? ""}`,
  );
}

function mapItem(row: Record<string, unknown>): AdminCalendarItem {
  return {
    id: String(row.id),
    kind: (ADMIN_CALENDAR_KINDS.includes(row.kind as AdminCalendarKind)
      ? row.kind
      : "task") as AdminCalendarKind,
    title: String(row.title ?? ""),
    notes: row.notes ? String(row.notes) : null,
    work_date: String(row.work_date),
    start_time: normalizeStartTime(row.start_time ? String(row.start_time) : null),
    remind_at: String(row.remind_at),
    status: row.status === "done" ? "done" : "open",
    completed_at: row.completed_at ? String(row.completed_at) : null,
  };
}

export async function listAdminCalendarItems(opts: {
  ownerId: string;
  fromDate: string;
  toDate: string;
}): Promise<{ ok: true; items: AdminCalendarItem[] } | { ok: false; missingTable: boolean; message: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("admin_calendar_items")
    .select(ITEM_COLUMNS)
    .eq("owner_id", opts.ownerId)
    .gte("work_date", opts.fromDate)
    .lte("work_date", opts.toDate)
    .order("work_date", { ascending: true })
    .order("start_time", { ascending: true, nullsFirst: true })
    .limit(500);

  if (error) {
    return {
      ok: false,
      missingTable: isMissingAdminCalendar(error),
      message: error.message,
    };
  }

  return { ok: true, items: (data ?? []).map((row) => mapItem(row as Record<string, unknown>)) };
}

export async function listUpcomingAdminCalendarItems(opts: {
  ownerId: string;
  fromDate: string;
  limit?: number;
}): Promise<{ ok: true; items: AdminCalendarItem[] } | { ok: false; missingTable: boolean; message: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("admin_calendar_items")
    .select(ITEM_COLUMNS)
    .eq("owner_id", opts.ownerId)
    .eq("status", "open")
    .gte("work_date", opts.fromDate)
    .order("work_date", { ascending: true })
    .order("start_time", { ascending: true, nullsFirst: true })
    .limit(opts.limit ?? 8);

  if (error) {
    return {
      ok: false,
      missingTable: isMissingAdminCalendar(error),
      message: error.message,
    };
  }

  return { ok: true, items: (data ?? []).map((row) => mapItem(row as Record<string, unknown>)) };
}
