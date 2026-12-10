import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { createClient } from "@/lib/supabase/server";

type ScheduledFollowup = {
  id: string;
  lead_id: string;
  interaction_type: string;
  notes: string;
  outcome: string | null;
  next_followup_at: string;
};

type LeadSummary = {
  id: string;
  student_name: string;
  course_interest: string | null;
};

export async function ScheduledFollowups({ userId }: { userId: string }) {
  const supabase = await createClient();
  const { data: leadRows, error: leadError } = await supabase
    .from("leads")
    .select("id, student_name, course_interest")
    .eq("assigned_to", userId);
  const assignedLeads = (leadRows ?? []) as LeadSummary[];
  const leads = new Map(assignedLeads.map((lead) => [lead.id, lead]));
  const followupResult =
    leadError || assignedLeads.length === 0
      ? { data: [], error: leadError }
      : await supabase
          .from("lead_followups")
          .select("id, lead_id, interaction_type, notes, outcome, next_followup_at")
          .in("lead_id", assignedLeads.map((lead) => lead.id))
          .not("next_followup_at", "is", null)
          .order("next_followup_at", { ascending: true })
          .limit(100);
  const followups = (followupResult.data ?? []) as ScheduledFollowup[];
  const loadError = Boolean(leadError || followupResult.error);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Lead follow-up schedule"
        title="My Reminders"
        description="Scheduled next-contact times for your leads. Keep the portal open to get a phone-style sound + browser alert when a follow-up is due (also listed under Notifications)."
      />
      {loadError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Scheduled follow-ups could not be loaded.
        </p>
      ) : followups.length === 0 ? (
        <EmptyState
          title="No scheduled follow-ups"
          description="Follow-ups with a next-contact date will appear here."
        />
      ) : (
        <div className="space-y-3">
          {followups.map((followup) => {
            const lead = leads.get(followup.lead_id);
            return (
              <article key={followup.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900">{lead?.student_name ?? "Assigned lead"}</h3>
                    {lead?.course_interest ? <p className="mt-1 text-sm text-slate-500">{lead.course_interest}</p> : null}
                  </div>
                  <time dateTime={followup.next_followup_at} className="text-sm font-semibold text-sky-800">
                    {new Date(followup.next_followup_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                  </time>
                </div>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{followup.notes}</p>
                {followup.outcome ? <p className="mt-2 text-sm text-slate-500">Outcome: {followup.outcome}</p> : null}
                <p className="mt-3 text-xs capitalize text-slate-400">{followup.interaction_type.replace(/_/g, " ")}</p>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
