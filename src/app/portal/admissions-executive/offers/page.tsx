import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { OFFER_STATUSES } from "@/lib/admissions/application-status";
import { AdmissionsStatusTable } from "@/lib/positions/admissions-list";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "Offers & Updates | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions Executive"
        title="Offers & Updates"
        description="Conditional and unconditional offers, deposits, CAS, visa and enrolment progress."
      />
      <AdmissionsStatusTable statuses={OFFER_STATUSES} editable emptyLabel="No offers recorded yet." />
    </div>
  );
}
