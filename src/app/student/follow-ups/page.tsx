import type { Metadata } from "next";
import { StudentFollowupPanel } from "@/components/student/student-followup-panel";
import { requireRole } from "@/lib/auth/server";
import { getLinkedStudentLead } from "@/lib/student/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Follow-ups | Global Guidance",
};

export default async function StudentFollowUpsPage() {
  const profile = await requireRole("student");
  const lead = await getLinkedStudentLead(profile.id);

  let items: Array<{
    id: string;
    interaction_type: string;
    notes: string;
    next_followup_at: string | null;
    created_at: string;
    outcome: string | null;
  }> = [];

  if (lead) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("lead_followups")
      .select("id, interaction_type, notes, next_followup_at, created_at, outcome")
      .eq("lead_id", lead.id)
      .or("interaction_type.eq.meeting,outcome.eq.student_request,outcome.eq.course_interest")
      .order("created_at", { ascending: false })
      .limit(40);

    items = (data ?? []).map((row) => ({
      id: String(row.id),
      interaction_type: String(row.interaction_type),
      notes: String(row.notes),
      next_followup_at:
        row.next_followup_at == null ? null : String(row.next_followup_at),
      created_at: String(row.created_at),
      outcome: row.outcome == null ? null : String(row.outcome),
    }));
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">Follow-ups</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Upcoming counselling meetings and your follow-up requests.
        </p>
      </header>

      {!lead ? (
        <p className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 text-sm text-[var(--text-muted)]">
          No linked student record yet.
        </p>
      ) : (
        <StudentFollowupPanel initial={items} />
      )}
    </div>
  );
}
