import type { Metadata } from "next";
import { SopWorkspace } from "@/components/portal/admissions-workspaces";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "SOP Builder | Global Guidance" };

export default async function Page() {
  await requirePosition(["student_counsellor", "jr_counsellor_tiktok"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Counsellor"
        title="SOP Builder"
        description="Draft a student's Statement of Purpose section by section and send it for review."
      />
      <SopWorkspace />
    </div>
  );
}
