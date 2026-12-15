import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { AdmissionsStatusTable } from "@/lib/positions/admissions-list";
import { requirePosition } from "@/lib/positions/access";

export const metadata: Metadata = { title: "Applications | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Admissions Executive" title="Application Management" description="Full admissions list available to your role." />
      <AdmissionsStatusTable />
    </div>
  );
}
