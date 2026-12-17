import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { BLOCKED_STATUSES } from "@/lib/admissions/application-status";
import { AdmissionsStatusTable } from "@/lib/positions/admissions-list";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "Pending Blocked | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions Executive"
        title="Pending / Blocked Files"
        description="Pending documents, entry-requirement issues, closed programmes and deferred applications that need action."
      />
      <AdmissionsStatusTable statuses={BLOCKED_STATUSES} editable emptyLabel="No blocked applications. Nice work." />
    </div>
  );
}
