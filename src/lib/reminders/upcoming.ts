import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/auth/types";
import { listUpcomingEvents } from "@/lib/events/queries";
import type { CompanyEvent } from "@/lib/events/types";

export type UpcomingLeadCall = {
  id: string;
  leadId: string;
  studentName: string;
  interactionType: string;
  notes: string;
  nextFollowupAt: string;
};

export async function getUpcomingLeadCalls(
  userId: string,
  limit = 12,
): Promise<UpcomingLeadCall[]> {
  const supabase = await createClient();
  const { data: leadRows } = await supabase
    .from("leads")
    .select("id, student_name")
    .eq("assigned_to", userId);

  const leads = leadRows ?? [];
  if (leads.length === 0) return [];

  const leadMap = new Map(leads.map((l) => [l.id, l.student_name as string]));
  const nowIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  const { data: followups } = await supabase
    .from("lead_followups")
    .select("id, lead_id, interaction_type, notes, next_followup_at")
    .in(
      "lead_id",
      leads.map((l) => l.id),
    )
    .not("next_followup_at", "is", null)
    .gte("next_followup_at", nowIso)
    .order("next_followup_at", { ascending: true })
    .limit(limit);

  return (followups ?? []).map((fu) => ({
    id: fu.id as string,
    leadId: fu.lead_id as string,
    studentName: leadMap.get(fu.lead_id as string) ?? "Lead",
    interactionType: String(fu.interaction_type),
    notes: String(fu.notes ?? ""),
    nextFollowupAt: fu.next_followup_at as string,
  }));
}

export async function getNotificationReminders(opts: {
  userId: string;
  role: AppRole;
}): Promise<{
  leadCalls: UpcomingLeadCall[];
  events: CompanyEvent[];
}> {
  const [leadCalls, eventsResult] = await Promise.all([
    opts.role === "staff" || opts.role === "admin"
      ? getUpcomingLeadCalls(opts.userId)
      : Promise.resolve([] as UpcomingLeadCall[]),
    listUpcomingEvents({ role: opts.role, includePastHours: 0, limit: 12 }),
  ]);

  return {
    leadCalls,
    events: eventsResult.ok ? eventsResult.events : [],
  };
}
