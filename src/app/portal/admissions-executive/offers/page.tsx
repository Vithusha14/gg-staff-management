import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { AdmissionsStatusTable } from "@/lib/positions/admissions-list";
import { requirePosition } from "@/lib/positions/access";

export const metadata: Metadata = { title: "Offers & Updates | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Admissions Executive" title="Offers / Updates Received" description="Accepted and enrolled statuses from admissions." />
      <AdmissionsStatusTable statuses={["accepted", "enrolled"]} emptyLabel="No offers recorded yet." />
    </div>
  );
}
