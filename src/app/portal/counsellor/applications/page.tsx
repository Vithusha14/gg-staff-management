import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { AdmissionsStatusTable } from "@/lib/positions/admissions-list";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "Application Tracking | Global Guidance" };

export default async function Page() {
  await requirePosition(["student_counsellor", "jr_counsellor_tiktok"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Counsellor"
        title="Application Progress"
        description="Visible admissions records according to your database permissions."
      />
      <AdmissionsStatusTable />
    </div>
  );
}
