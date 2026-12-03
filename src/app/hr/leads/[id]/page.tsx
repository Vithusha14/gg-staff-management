import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LeadDetail } from "@/components/leads/lead-detail";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { requireRole } from "@/lib/auth/server";
import {
  getLead,
  getLeadFollowups,
  isLeadWorkflowReady,
} from "@/lib/leads/server";

export const metadata: Metadata = { title: "Lead Details | Global Guidance" };

export default async function HrLeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("hr_manager");
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;
  const { id } = await params;
  const [lead, followups] = await Promise.all([
    getLead(id),
    getLeadFollowups(id),
  ]);
  if (!lead) notFound();
  return (
    <LeadDetail
      lead={lead}
      followups={followups.ok ? followups.followups : []}
      followupsFailed={!followups.ok}
      role="hr_manager"
      basePath="/hr/leads"
    />
  );
}
