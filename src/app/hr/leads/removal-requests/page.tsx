import type { Metadata } from "next";
import { LeadRemovalRequestsSection } from "@/components/leads/lead-removal-requests-section";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { requireRole } from "@/lib/auth/server";
import { isLeadWorkflowReady } from "@/lib/leads/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Lead Removal Requests | Global Guidance",
};

export default async function HrLeadRemovalRequestsPage() {
  await requireRole("hr_manager");
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="HR requests"
        title="Lead removal requests"
        description="When staff delete a lead from their list, the request lands here. Approve to unassign, reject to keep the assignment, or open the lead to review details."
      />
      <LeadRemovalRequestsSection detailBasePath="/hr/leads" />
    </div>
  );
}
