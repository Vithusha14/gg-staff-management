import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { AdmissionsStatusTable } from "@/lib/positions/admissions-list";
import { requirePosition } from "@/lib/positions/access";

export const metadata: Metadata = { title: "Pending Blocked | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Admissions Executive" title="Pending / Blocked Files" description="Documents pending or under review." />
      <AdmissionsStatusTable statuses={["documents_pending", "under_review"]} />
    </div>
  );
}
