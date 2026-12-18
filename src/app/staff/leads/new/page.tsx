import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LeadForm } from "@/components/leads/lead-form";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { requireRole } from "@/lib/auth/server";
import { isLeadWorkflowReady } from "@/lib/leads/server";
import { canCreateLead, getHomePath } from "@/lib/positions/paths";

export const metadata: Metadata = { title: "Add Lead | Global Guidance" };

export const instant = false;

export default async function StaffCreateLeadPage() {
  const profile = await requireRole("staff");
  if (!canCreateLead(profile)) redirect(getHomePath(profile));
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;

  return (
    <LeadForm
      staff={[]}
      staffLoadError={false}
      backHref="/staff/leads/centre"
      lockAssigneeId={profile.id}
      lockAssigneeLabel={profile.fullName || "You"}
    />
  );
}
