import type { Metadata } from "next";
import { Suspense } from "react";
import {
  StaffLeadCentre,
  type CentreLead,
} from "@/components/leads/staff-lead-centre";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import {
  getLeadActivity,
  getLeadFollowups,
  isLeadWorkflowReady,
} from "@/lib/leads/server";
import { leadFollowupSchema, leadSchema, type LeadActivity, type LeadFollowup } from "@/lib/leads/types";

export const metadata: Metadata = { title: "Lead Centre | Global Guidance" };

export default async function StaffLeadCentrePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("staff");
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;

  const params = await searchParams;
  const initialLeadId = typeof params.lead === "string" ? params.lead : null;
  const initialTab = typeof params.tab === "string" ? params.tab : null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .select("*")
    .eq("assigned_to", profile.id)
    .order("updated_at", { ascending: false })
    .limit(200);

  if (error) {
    return (
      <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
        Leads could not be loaded for Lead Centre.
      </p>
    );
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
      pipeline_stage: raw.pipeline_stage == null ? null : String(raw.pipeline_stage),
      is_flagged: raw.is_flagged === true,
      flag_reason: raw.flag_reason == null ? null : String(raw.flag_reason),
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

  return (
    <Suspense fallback={<p className="text-sm text-[var(--text-muted)]">Loading Lead Centre…</p>}>
      <StaffLeadCentre
        leads={leads}
        followupsByLead={followupsByLead}
        activitiesByLead={activitiesByLead}
        staffName={profile.fullName}
        initialLeadId={initialLeadId}
        initialTab={initialTab}
      />
    </Suspense>
  );
}
