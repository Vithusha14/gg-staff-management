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

export const metadata: Metadata = { title: "My Lead | Global Guidance" };

export default async function StaffLeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const profile = await requireRole("staff");
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;
  const { id } = await params;
  const [lead, followups, activity] = await Promise.all([
    getLead(id),
    getLeadFollowups(id),
    getLeadActivity(id),
  ]);
  if (!lead || lead.assigned_to !== profile.id) notFound();
  return (
    <LeadDetail
      lead={lead}
      followups={followups.ok ? followups.followups : []}
      followupsFailed={!followups.ok}
      activities={activity.ok ? activity.activities : []}
      activityFailed={!activity.ok}
      role="staff"
      basePath="/staff/leads"
    />
  );
}
