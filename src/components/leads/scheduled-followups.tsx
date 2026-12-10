import Link from "next/link";
import { CalendarClock, Phone } from "lucide-react";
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

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString("en-LK", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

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
          .in(
            "lead_id",
            assignedLeads.map((lead) => lead.id),
          )
          .not("next_followup_at", "is", null)
          .order("next_followup_at", { ascending: true })
          .limit(100);
  const followups = (followupResult.data ?? []) as ScheduledFollowup[];
  const loadError = Boolean(leadError || followupResult.error);
  const now = Date.now();

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Lead follow-up schedule"
        title="My Reminders"
        description="Scheduled next-contact times for your leads. Keep the portal open for phone-style alerts when due."
      />
      {loadError ? (
        <p
          role="alert"
          className="rounded-xl border border-[color-mix(in_srgb,var(--danger)_40%,var(--border))] bg-[color-mix(in_srgb,var(--danger)_12%,var(--bg-surface))] px-4 py-3 text-sm text-[var(--text-primary)]"
        >
          Scheduled follow-ups could not be loaded.
        </p>
      ) : followups.length === 0 ? (
        <EmptyState
          title="No scheduled follow-ups"
          description="Follow-ups with a next-contact date will appear here."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {followups.map((followup) => {
            const lead = leads.get(followup.lead_id);
            const due = new Date(followup.next_followup_at).getTime();
            const isDue = due <= now;
            const isSoon = !isDue && due - now < 24 * 60 * 60 * 1000;
            return (
              <article
                key={followup.id}
                className="gg-card flex flex-col p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold text-[var(--text-primary)]">
                      {lead?.student_name ?? "Assigned lead"}
                    </h3>
                    {lead?.course_interest ? (
                      <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                        {lead.course_interest}
                      </p>
                    ) : null}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                      isDue
                        ? "bg-[color-mix(in_srgb,var(--danger)_18%,var(--bg-elevated))] text-[var(--danger)]"
                        : isSoon
                          ? "bg-[color-mix(in_srgb,var(--warning)_18%,var(--bg-elevated))] text-[var(--warning)]"
                          : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                    }`}
                  >
                    {isDue ? "Due" : isSoon ? "Soon" : "Scheduled"}
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-[var(--accent)]">
                  <CalendarClock className="size-4 shrink-0" aria-hidden />
                  <time dateTime={followup.next_followup_at}>{formatWhen(followup.next_followup_at)}</time>
                </div>

                {followup.notes ? (
                  <p className="mt-3 line-clamp-3 flex-1 text-sm leading-5 text-[var(--text-muted)]">
                    {followup.notes}
                  </p>
                ) : (
                  <div className="flex-1" />
                )}

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                  <span className="inline-flex items-center gap-1 text-xs font-medium capitalize text-[var(--text-muted)]">
                    <Phone className="size-3.5" aria-hidden />
                    {followup.interaction_type.replace(/_/g, " ")}
                  </span>
                  <Link href="/staff/leads" className="gg-btn text-xs">
                    Open leads
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
