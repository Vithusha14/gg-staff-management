import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { colomboDate } from "@/lib/attendance/today";
import { AdmissionsStatusTable } from "@/lib/positions/admissions-list";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "Submitted Today | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  const today = colomboDate();
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions Executive"
        title="Applications Submitted Today"
        description={`Applications created on ${today} (Colombo time).`}
      />
      <AdmissionsStatusTable
        dayStart={`${today}T00:00:00+05:30`}
        dayEnd={`${today}T23:59:59+05:30`}
        editable
        emptyLabel="No applications created today."
      />
    </div>
  );
}
