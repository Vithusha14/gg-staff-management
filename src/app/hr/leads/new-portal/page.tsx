import type { Metadata } from "next";
import { NewPortalLeadsPanel } from "@/components/leads/new-portal-leads-panel";
import { requireRole } from "@/lib/auth/server";
import { getStaffAssignees } from "@/lib/leads/server";
import { loadNewPortalLeads } from "@/lib/leads/load-new-portal-leads";

export const instant = false;

export const metadata: Metadata = { title: "New Leads | Global Guidance" };

export default async function HrNewPortalLeadsPage() {
  await requireRole("hr_manager");
  const [data, assignees] = await Promise.all([
    loadNewPortalLeads({ limit: 150 }),
    getStaffAssignees(),
  ]);

  if (!data.ok) {
    return (
      <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700">
        {data.message}
      </p>
    );
  }

  return (
    <NewPortalLeadsPanel
      leads={data.leads}
      role="hr_manager"
      centreBasePath="/hr/leads/centre"
      staff={assignees.ok ? assignees.staff : []}
    />
  );
}
