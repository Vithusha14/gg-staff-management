import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LeadForm } from "@/components/leads/lead-form";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { requireRole } from "@/lib/auth/server";
import {
  getLead,
  getStaffAssignees,
  isLeadWorkflowReady,
} from "@/lib/leads/server";


export const instant = false;
export const metadata: Metadata = { title: "Edit Lead | Global Guidance" };

export default async function AdminEditLeadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("admin");
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;
  const { id } = await params;
  const [lead, staffResult] = await Promise.all([
    getLead(id),
    getStaffAssignees(),
  ]);
  if (!lead) notFound();
  return (
    <LeadForm
      lead={lead}
      staff={staffResult.ok ? staffResult.staff : []}
      staffLoadError={!staffResult.ok}
      backHref={`/admin/leads/${id}`}
    />
  );
}
