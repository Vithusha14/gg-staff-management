import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LeadDetail } from "@/components/leads/lead-detail";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import {
  getLeadActivity,
  getLead,
  getLeadFollowups,
  isLeadWorkflowReady,
} from "@/lib/leads/server";
import { LeadProfileEditor, type EditableLead } from "./lead-profile-editor";

export const metadata: Metadata = { title: "My Lead | Global Guidance" };

export default async function StaffLeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const profile = await requireRole("staff");
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;
  const { id } = await params;
  const supabase = await createClient();
  const [lead, followups, activity, extra] = await Promise.all([
    getLead(id),
    getLeadFollowups(id),
    getLeadActivity(id),
    supabase.from("leads").select("*").eq("id", id).eq("assigned_to", profile.id).maybeSingle(),
  ]);
  if (!lead || lead.assigned_to !== profile.id) notFound();

  const row = (extra.data ?? {}) as Record<string, unknown>;
  const text = (v: unknown) => (v == null ? "" : String(v));
  const editable: EditableLead = {
    id: lead.id,
    name: lead.student_name,
    phone: text(lead.student_phone),
    email: text(lead.student_email),
    destination: text(row.destination),
    course: text(lead.course_interest),
    studyLevel: text(row.study_level),
    englishTest: text(row.english_test),
    source: text(lead.source),
    university: text(row.university),
    intake: text(row.intake),
    budget: text(row.budget),
    score: text(row.score),
    pipelineStage: text(row.pipeline_stage) || "new_enquiry",
    nextAction: text(row.next_action),
    notes: text(lead.notes),
    isFlagged: row.is_flagged === true,
    flagReason: text(row.flag_reason),
  };

  return (
    <>
      <LeadProfileEditor lead={editable} />
      <LeadDetail
        lead={lead}
        followups={followups.ok ? followups.followups : []}
        followupsFailed={!followups.ok}
        activities={activity.ok ? activity.activities : []}
        activityFailed={!activity.ok}
        role="staff"
        basePath="/staff/leads"
      />
    </>
  );
}