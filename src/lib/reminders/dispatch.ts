import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/auth/types";
import type { DueAlert } from "./types";

export type { DueAlert } from "./types";

const WINDOW_MS = 2 * 60 * 1000; // fire within 2 minutes of due time

function roleAudiences(role: AppRole): string[] {
  if (role === "admin") return ["all", "admin", "staff", "hr"];
  if (role === "hr_manager") return ["all", "hr", "staff"];
  return ["all", "staff"];
}

/**
 * Creates in-app notifications for due company events + lead follow-ups.
 * Uses service role so staff/HR can trigger fan-out. Dedupes via reminder_dispatches.
 * Also returns due items for the current user (for phone-style browser alerts).
 */
export async function dispatchDueReminders(opts: {
  userId: string;
  role: AppRole;
}): Promise<{ ok: true; dueForUser: DueAlert[] } | { ok: false; message: string }> {
  const admin = createAdminClient();
  if (!admin) {
    return { ok: false, message: "Service role not configured." };
  }

  try {
  const now = Date.now();
  const from = new Date(now - WINDOW_MS).toISOString();
  const to = new Date(now + 30_000).toISOString(); // slight future skew
  const dueForUser: DueAlert[] = [];

  // Independent lookups start now and run alongside the event fan-out below.
  const supabase = await createClient();
  const audiences = roleAudiences(opts.role);
  const upcomingTo = new Date(now + WINDOW_MS).toISOString();
  const myLeadsPromise = supabase
    .from("leads")
    .select("id, student_name")
    .eq("assigned_to", opts.userId);
  const soonEventsPromise = admin
    .from("company_events")
    .select("id, title, description, location, starts_at, audience")
    .eq("is_active", true)
    .in("audience", audiences)
    .gte("starts_at", from)
    .lte("starts_at", upcomingTo);

  // --- Company events due now ---
  const { data: events, error: eventsError } = await admin
    .from("company_events")
    .select("id, title, description, location, starts_at, audience, alert_sent_at, is_active")
    .eq("is_active", true)
    .is("alert_sent_at", null)
    .gte("starts_at", from)
    .lte("starts_at", to);

  if (!eventsError && events?.length) {
    const { data: profiles } = await admin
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
        const { error: dupErr } = await admin.from("reminder_dispatches").insert({
          kind: "company_event",
          source_id: event.id,
          user_id: recipient.id,
          title,
          body,
        });
        if (dupErr) continue; // already dispatched

        await admin.from("notifications").insert({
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

      await admin
        .from("company_events")
        .update({ alert_sent_at: new Date().toISOString() })
        .eq("id", event.id);
    }
  }

  // --- Lead follow-ups due now (for assigned staff) ---
  const { data: myLeads } = await myLeadsPromise;

  if (myLeads?.length) {
    const leadMap = new Map(myLeads.map((l) => [l.id, l.student_name as string]));
    const { data: followups } = await admin
      .from("lead_followups")
      .select("id, lead_id, interaction_type, notes, next_followup_at")
      .in(
        "lead_id",
        myLeads.map((l) => l.id),
      )
      .not("next_followup_at", "is", null)
      .gte("next_followup_at", from)
      .lte("next_followup_at", to);

    for (const fu of followups ?? []) {
      const student = leadMap.get(fu.lead_id) ?? "Lead";
      const title = `Follow-up call: ${student}`;
      const body = [
        `Type: ${String(fu.interaction_type).replace(/_/g, " ")}`,
        fu.notes?.trim() || null,
        `Scheduled: ${new Date(fu.next_followup_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}`,
      ]
        .filter(Boolean)
        .join("\n");

      const { error: dupErr } = await admin.from("reminder_dispatches").insert({
        kind: "lead_followup",
        source_id: fu.id,
        user_id: opts.userId,
        title,
        body,
      });
      if (dupErr) continue;

      await admin.from("notifications").insert({
        user_id: opts.userId,
        created_by: opts.userId,
        notification_type: "lead_followup_due",
        title,
        body,
      });

      dueForUser.push({
        kind: "lead_followup",
        sourceId: fu.id,
        title,
        body,
        at: fu.next_followup_at,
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

  return { ok: true, dueForUser };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Reminder dispatch failed.";
    console.error("dispatchDueReminders", message);
    return { ok: false, message };
  }
}
