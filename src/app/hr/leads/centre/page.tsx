import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffLeadCentre } from "@/components/leads/staff-lead-centre";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { requireRole } from "@/lib/auth/server";
import { getStaffAssignees, isLeadWorkflowReady } from "@/lib/leads/server";
import { loadLeadCentreData } from "@/lib/leads/load-lead-centre";

export const instant = false;

export const metadata: Metadata = { title: "Lead Centre | Global Guidance" };

export default async function HrLeadCentrePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("hr_manager");
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;

  const params = await searchParams;
  const initialLeadId = typeof params.lead === "string" ? params.lead : null;
  const initialTab = typeof params.tab === "string" ? params.tab : null;

  const [data, assignees] = await Promise.all([
    loadLeadCentreData({ limit: 200 }),
    getStaffAssignees(),
  ]);
  if (!data.ok) {
    return (
      <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
        {data.message}
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <Suspense fallback={<p className="text-sm text-[var(--text-muted)]">Loading Lead Centre…</p>}>
        <StaffLeadCentre
          leads={data.leads}
          followupsByLead={data.followupsByLead}
          activitiesByLead={data.activitiesByLead}
          emailsByLead={data.emailsByLead}
          staffName={profile.fullName}
          assigneeNames={data.assigneeNames}
          assignees={assignees.ok ? assignees.staff : []}
          canAssign
          initialLeadId={initialLeadId}
          initialTab={initialTab}
          basePath="/hr/leads/centre"
          backHref="/hr/follow-ups"
          backLabel="Lead follow-ups →"
          createLeadHref="/hr/leads/new"
          allowRemovalRequest
          removalMode="unassign"
        />
      </Suspense>
    </div>
  );
}
