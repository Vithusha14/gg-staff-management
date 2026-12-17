import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LeadDetail } from "@/components/leads/lead-detail";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { requireRole } from "@/lib/auth/server";
import {
  getLeadActivity,
  getLead,
  getLeadFollowups,
  isLeadWorkflowReady,
} from "@/lib/leads/server";

import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Lead Details | Global Guidance" };

export default async function AdminLeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("admin");
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;
  const { id } = await params;
  const supabase = await createClient();
  const [lead, followups, activity, extra] = await Promise.all([
    getLead(id),
    getLeadFollowups(id),
    getLeadActivity(id),
    supabase
      .from("leads")
      .select(
        "destination, student_user_id, university, student_interest_type, student_interest_submitted_at, ceo_notes",
      )
      .eq("id", id)
      .maybeSingle(),
  ]);
  if (!lead) notFound();
  const row = (extra.data ?? {}) as {
    destination?: string | null;
    student_user_id?: string | null;
    university?: string | null;
    student_interest_type?: string | null;
    student_interest_submitted_at?: string | null;
    ceo_notes?: string | null;
  };
  return (
    <LeadDetail
      lead={lead}
      followups={followups.ok ? followups.followups : []}
      followupsFailed={!followups.ok}
      activities={activity.ok ? activity.activities : []}
      activityFailed={!activity.ok}
      role="admin"
      basePath="/admin/leads"
      destination={row.destination ?? null}
      studentUserId={row.student_user_id ?? null}
      university={row.university ?? null}
      interestType={row.student_interest_type ?? null}
      interestSubmittedAt={row.student_interest_submitted_at ?? null}
      ceoNotes={row.ceo_notes ?? null}
    />
  );
}
