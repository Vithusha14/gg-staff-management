import "server-only";

import { createClient } from "@/lib/supabase/server";
import { readDelegationStatusForRequest } from "@/lib/supabase/impersonation";
import type { AppRole } from "@/lib/auth/types";
import { adminCalendarKindLabel, formatAdminCalendarTime, type AdminCalendarKind } from "@/lib/planner/admin-calendar-shared";
import { colomboDate } from "@/lib/attendance/today";
import { eodReportReminder } from "./eod-report";
import type { DueAlert } from "./types";

export type { DueAlert } from "./types";

const WINDOW_MS = 2 * 60 * 1000; // fire within 2 minutes of due time

type DueLeadFollowup = {
  id: string;
  interactionType: string;
  notes: string | null;
  nextFollowupAt: string;
  studentName: string;
};

async function loadDueLeadFollowups(
  client: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  from: string,
  to: string,
): Promise<DueLeadFollowup[]> {
  const { data: leads, error: leadError } = await client
    .from("leads")
    .select("id, student_name")
    .eq("assigned_to", userId);
  if (leadError || !leads?.length) return [];

  const names = new Map(leads.map((lead) => [String(lead.id), String(lead.student_name ?? "Lead")]));
  const { data: followups, error } = await client
    .from("lead_followups")
    .select("id, lead_id, interaction_type, notes, next_followup_at")
    .in("lead_id", [...names.keys()])
    .not("next_followup_at", "is", null)
    .gte("next_followup_at", from)
    .lte("next_followup_at", to)
    .order("next_followup_at", { ascending: true })
    .limit(40);
  if (error) {
    console.error("Due lead reminders could not be loaded.", error.message);
    return [];
  }

  return (followups ?? []).map((row) => ({
    id: String(row.id),
    interactionType: String(row.interaction_type ?? "other"),
    notes: row.notes ? String(row.notes) : null,
    nextFollowupAt: String(row.next_followup_at),
    studentName: names.get(String(row.lead_id)) ?? "Lead",
  }));
}

async function loadEodReportReminder(
  client: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  role: AppRole,
  delegated: boolean,
): Promise<DueAlert | null> {
  if (role !== "staff" && role !== "hr_manager" && role !== "admin") return null;

  const fired = await client.rpc("fire_eod_report_reminders");
  if (!fired.error) {
    const payload = fired.data as { due?: boolean; work_date?: string; title?: string; body?: string; at?: string } | null;
    if (!payload?.due || !payload.work_date || !payload.title || !payload.body || !payload.at) return null;
    if (role === "admin") return null;
    return {
      kind: "eod_report",
      sourceId: payload.work_date,
      title: payload.title,
      body: payload.body,
      at: payload.at,
    };
  }

  // Until the reminder SQL is applied, still alert the person who is signed in.
  if (delegated || (role !== "staff" && role !== "hr_manager")) return null;
  const slot = eodReportReminder();
  if (!slot) return null;

  const [{ data: report }, { data: leave }] = await Promise.all([
    client
      .from("staff_daily_attendance")
      .select("eod_status")
      .eq("user_id", userId)
      .eq("work_date", slot.workDate)
      .maybeSingle(),
    client
      .from("leave_requests")
      .select("id")
      .eq("employee_id", userId)
      .eq("status", "approved")
      .lte("start_date", slot.workDate)
      .gte("end_date", slot.workDate)
      .limit(1)
      .maybeSingle(),
  ]);
  if (leave) return null;
  if (["submitted", "under_review", "reviewed"].includes(String(report?.eod_status ?? ""))) return null;

  return {
    kind: "eod_report",
    sourceId: slot.workDate,
    title: slot.title,
    body: slot.body,
    at: slot.remindAt,
  };
}

function roleAudiences(role: AppRole): string[] {
  if (role === "admin") return ["all", "admin", "staff", "hr"];
  if (role === "hr_manager") return ["all", "hr", "staff"];
  return ["all", "staff"];
}

/**
 * Creates in-app notifications for due company events + lead follow-ups.
 * Uses the request identity and existing RLS for every read and write.
 * Also returns due items for the current user (for phone-style browser alerts).
 */
export async function dispatchDueReminders(opts: {
  userId: string;
  role: AppRole;
}): Promise<{ ok: true; dueForUser: DueAlert[] } | { ok: false; message: string }> {
  const client = await createClient();
  const delegated = await readDelegationStatusForRequest();

  try {
  const now = Date.now();
  const from = new Date(now - WINDOW_MS).toISOString();
  const to = new Date(now + 30_000).toISOString(); // slight future skew
  const dueForUser: DueAlert[] = [];

  // Independent lookups start now and run alongside the event fan-out below.
  const audiences = roleAudiences(opts.role);
  const upcomingTo = new Date(now + WINDOW_MS).toISOString();
  const overdueFrom = new Date(now - 14 * 24 * 60 * 60 * 1000).toISOString();
  const dueFollowupsPromise = loadDueLeadFollowups(client, opts.userId, overdueFrom, to);
  const soonEventsPromise = client
    .from("company_events")
    .select("id, title, description, location, starts_at, audience")
    .eq("is_active", true)
    .in("audience", audiences)
    .gte("starts_at", from)
    .lte("starts_at", upcomingTo);

  // --- Company events due now ---
  const { data: events, error: eventsError } = await client
    .from("company_events")
    .select("id, title, description, location, starts_at, audience, alert_sent_at, is_active")
    .eq("is_active", true)
    .is("alert_sent_at", null)
    .gte("starts_at", from)
    .lte("starts_at", to);

  if (!delegated.active && opts.role === "admin" && !eventsError && events?.length) {
    const { data: profiles } = await client
      .from("profiles")
      .select("id, role")
      .in("employment_status", ["active", "on_leave"]);

    for (const event of events) {
      const audience = String(event.audience ?? "all");
      const recipients = (profiles ?? []).filter((p) => {
        if (audience === "all") return true;
        if (audience === "staff") return p.role === "staff";
        if (audience === "hr") return p.role === "hr_manager";
        if (audience === "admin") return p.role === "admin";
        return false;
      });

      const title = `Event now: ${event.title}`;
      const body = [
        event.location ? `Location: ${event.location}` : null,
        event.description?.trim() || null,
        `Starts: ${new Date(event.starts_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}`,
      ]
        .filter(Boolean)
        .join("\n");

      for (const recipient of recipients) {
        const { error: dupErr } = await client.from("reminder_dispatches").insert({
          kind: "company_event",
          source_id: event.id,
          user_id: recipient.id,
          title,
          body,
        });
        if (dupErr) continue; // already dispatched

        await client.from("notifications").insert({
          user_id: recipient.id,
          created_by: opts.userId,
          notification_type: "company_event",
          title,
          body,
        });

        if (recipient.id === opts.userId) {
          dueForUser.push({
            kind: "company_event",
            sourceId: event.id,
            title,
            body,
            at: event.starts_at,
          });
        }
      }

      await client
        .from("company_events")
        .update({ alert_sent_at: new Date().toISOString() })
        .eq("id", event.id);
    }
  }

  // --- Lead follow-ups that are due or overdue (for assigned staff) ---
  const followups = await dueFollowupsPromise;

  for (const fu of followups) {
      const title = `Follow-up call: ${fu.studentName}`;
      const body = [
        `Type: ${fu.interactionType.replace(/_/g, " ")}`,
        fu.notes?.trim() || null,
        `Scheduled: ${new Date(fu.nextFollowupAt).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}`,
      ]
        .filter(Boolean)
        .join("\n");

      const fired = await client.rpc("fire_lead_followup_reminder", { p_followup_id: fu.id });
      if (!fired.error) {
        if (fired.data === true) {
          dueForUser.push({
            kind: "lead_followup",
            sourceId: fu.id,
            title,
            body,
            at: fu.nextFollowupAt,
          });
        }
        continue;
      }

      // Until the reminder SQL is applied, still show the due alert to this person.
      dueForUser.push({
        kind: "lead_followup",
        sourceId: fu.id,
        title,
        body,
        at: fu.nextFollowupAt,
      });
  }

  if (opts.role === "admin" && !delegated.active) {
    const today = colomboDate();
    const overdueFrom = colomboDate(new Date(now - 14 * 24 * 60 * 60 * 1000));
    const { data: calendarItems } = await client
      .from("admin_calendar_items")
      .select("id, kind, title, notes, work_date, start_time, remind_at, status")
      .eq("owner_id", opts.userId)
      .eq("status", "open")
      .lte("remind_at", to)
      .gte("work_date", overdueFrom)
      .order("remind_at", { ascending: true })
      .limit(20);

    for (const item of calendarItems ?? []) {
      const kind = (item.kind === "meeting" || item.kind === "work" ? item.kind : "task") as AdminCalendarKind;
      const title = `${adminCalendarKindLabel(kind)} reminder: ${item.title}`;
      const body = [
        `${item.work_date} · ${formatAdminCalendarTime(item.start_time ? String(item.start_time) : null)}`,
        item.notes?.trim() || null,
        item.work_date < today ? "This item is still open." : "Due now.",
      ]
        .filter(Boolean)
        .join("\n");

      const { error: dupErr } = await client.from("reminder_dispatches").insert({
        kind: "admin_calendar",
        source_id: item.id,
        user_id: opts.userId,
        title,
        body,
      });
      if (dupErr) continue;

      await client.from("notifications").insert({
        user_id: opts.userId,
        created_by: opts.userId,
        notification_type: "admin_calendar_reminder",
        title,
        body,
      });

      dueForUser.push({
        kind: "admin_calendar",
        sourceId: item.id,
        title,
        body,
        at: item.remind_at,
      });
    }
  }

  // Also surface events that are due for this user even if already marked
  // (e.g. page open exactly at time) - upcoming in next 2 min for UI ring.
  const { data: soonEvents } = await soonEventsPromise;

  for (const event of soonEvents ?? []) {
    if (dueForUser.some((d) => d.kind === "company_event" && d.sourceId === event.id)) continue;
    dueForUser.push({
      kind: "company_event",
      sourceId: event.id,
      title: `Event now: ${event.title}`,
      body: [event.location, event.description].filter(Boolean).join(" · ") || "Company event starting now.",
      at: event.starts_at,
    });
  }

  const eodAlert = await loadEodReportReminder(client, opts.userId, opts.role, delegated.active);
  if (eodAlert) dueForUser.push(eodAlert);

  return { ok: true, dueForUser };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Reminder dispatch failed.";
    console.error("dispatchDueReminders", message);
    return { ok: false, message };
  }
}
