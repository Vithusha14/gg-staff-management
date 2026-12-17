import type { Metadata } from "next";
import { LeadForm } from "@/components/leads/lead-form";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { requireRole } from "@/lib/auth/server";
import {
  getStaffAssignees,
  isLeadWorkflowReady,
} from "@/lib/leads/server";


export const instant = false;
export const metadata: Metadata = { title: "Create Lead | Global Guidance" };

export default async function HrCreateLeadPage() {
  await requireRole("hr_manager");
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;
  const staffResult = await getStaffAssignees();
  return (
    <LeadForm
      staff={staffResult.ok ? staffResult.staff : []}
      staffLoadError={!staffResult.ok}
      backHref="/hr/leads/centre"
    />
  );
}