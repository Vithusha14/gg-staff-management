import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { BLOCKED_STATUSES } from "@/lib/admissions/application-status";
import { AdmissionsStatusTable } from "@/lib/positions/admissions-list";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "Pending / Blocked Applications | Global Guidance" };

export default async function AdmissionsBlockedPage() {
  await requirePosition(["head_admissions_hr"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions"
        title="Pending / Blocked Applications"
        description="Files waiting on documents, failing entry requirements, on closed programmes or deferred. Reassign or update status here."
      />
      <AdmissionsStatusTable statuses={BLOCKED_STATUSES} editable emptyLabel="No pending or blocked applications." />
    </div>
  );
}
