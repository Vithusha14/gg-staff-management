import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  getLeadActivity,
  getLeadFollowups,
} from "@/lib/leads/server";
import {
  leadFollowupSchema,
  leadSchema,
  type LeadActivity,
  type LeadFollowup,
} from "@/lib/leads/types";
import type { CentreEmailMessage, CentreLead } from "@/components/leads/staff-lead-centre";

function displayName(row: {
  first_name: string | null;
  last_name: string | null;
}) {
  return [row.first_name, row.last_name].filter(Boolean).join(" ") || "Team member";
}

export async function loadLeadCentreData(opts: {
  /** When set, only leads assigned to this user (staff centre). */
  assignedTo?: string;
  limit?: number;
}): Promise<
  | {
      ok: true;
      leads: CentreLead[];
      followupsByLead: Record<string, LeadFollowup[]>;
      activitiesByLead: Record<string, LeadActivity[]>;
      emailsByLead: Record<string, CentreEmailMessage[]>;
      assigneeNames: Record<string, string>;
    }
  | { ok: false; message: string }
> {
  const supabase = await createClient();
  let query = supabase
    .from("leads")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(opts.limit ?? 200);

  if (opts.assignedTo) {
    query = query.eq("assigned_to", opts.assignedTo);
  }

  const { data, error } = await query;
  if (error) {
    return { ok: false, message: "Leads could not be loaded for Lead Centre." };
  }

  const leads: CentreLead[] = [];
  for (const row of data ?? []) {
    const parsed = leadSchema.safeParse(row);
    if (!parsed.success) continue;
    const raw = row as Record<string, unknown>;
    leads.push({
      ...parsed.data,
      destination: raw.destination == null ? null : String(raw.destination),
      intake: raw.intake == null ? null : String(raw.intake),
      university: raw.university == null ? null : String(raw.university),
      pipeline_stage: raw.pipeline_stage == null ? null : String(raw.pipeline_stage),
      lead_category: raw.lead_category == null ? null : String(raw.lead_category),
      is_flagged: raw.is_flagged === true,
      flag_reason: raw.flag_reason == null ? null : String(raw.flag_reason),
      student_user_id:
        raw.student_user_id == null ? null : String(raw.student_user_id),
      student_interest_type:
        raw.student_interest_type == null
          ? null
          : String(raw.student_interest_type),
      student_interest_submitted_at:
        raw.student_interest_submitted_at == null
          ? null
          : String(raw.student_interest_submitted_at),
    });
  }

  const followupsByLead: Record<string, LeadFollowup[]> = {};
  const activitiesByLead: Record<string, LeadActivity[]> = {};

  await Promise.all(
    leads.slice(0, 250).map(async (lead) => {
      const [fu, act] = await Promise.all([getLeadFollowups(lead.id), getLeadActivity(lead.id)]);
      if (fu.ok) {
        followupsByLead[lead.id] = fu.followups
          .map((item) => leadFollowupSchema.safeParse(item))
          .filter((r) => r.success)
          .map((r) => r.data);
      } else {
        followupsByLead[lead.id] = [];
      }
      activitiesByLead[lead.id] = act.ok ? act.activities : [];
    }),
  );

  const assigneeIds = [
    ...new Set(leads.map((l) => l.assigned_to).filter((id): id is string => Boolean(id))),
  ];
  const assigneeNames: Record<string, string> = {};
  if (assigneeIds.length) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, first_name, last_name")
      .in("id", assigneeIds);
    for (const p of profiles ?? []) {
      assigneeNames[p.id] = displayName(p);
    }
  }

  const emailsByLead: Record<string, CentreEmailMessage[]> = {};
  const leadIds = leads.map((l) => l.id);
  if (leadIds.length) {
    const { data: emailRows } = await supabase
      .from("comm_email_messages")
      .select(
        "id, lead_id, direction, status, sender, recipient, subject, body_text, snippet, sent_at, received_at, created_at, gmail_thread_id",
      )
      .in("lead_id", leadIds)
      .order("created_at", { ascending: false })
      .limit(500);

    for (const row of (emailRows ?? []) as Record<string, unknown>[]) {
      const leadId = String(row.lead_id ?? "");
      if (!leadId) continue;
      const item: CentreEmailMessage = {
        id: String(row.id),
        direction: String(row.direction ?? ""),
        status: String(row.status ?? ""),
        sender: String(row.sender ?? ""),
        recipient: String(row.recipient ?? ""),
        subject: String(row.subject ?? ""),
        body_text: (row.body_text as string | null) ?? null,
        snippet: (row.snippet as string | null) ?? null,
        sent_at: (row.sent_at as string | null) ?? null,
        received_at: (row.received_at as string | null) ?? null,
        created_at: String(row.created_at),
        gmail_thread_id: (row.gmail_thread_id as string | null) ?? null,
      };
      if (!emailsByLead[leadId]) emailsByLead[leadId] = [];
      emailsByLead[leadId].push(item);
    }
  }

  return { ok: true, leads, followupsByLead, activitiesByLead, emailsByLead, assigneeNames };
}
