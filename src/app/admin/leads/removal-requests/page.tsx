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

export default async function AdminLeadRemovalRequestsPage() {
  await requireRole("admin");
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admin requests"
        title="Lead removal requests"
        description="When staff delete a lead from their list, the request lands here for Admin and HR. Approve to unassign, reject to keep the assignment, or view lead details."
      />
      <LeadRemovalRequestsSection detailBasePath="/admin/leads" />
    </div>
  );
}
