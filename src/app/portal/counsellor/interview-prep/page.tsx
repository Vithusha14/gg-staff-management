import type { Metadata } from "next";
import { InterviewWorkspace } from "@/components/portal/admissions-workspaces";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "Interview Prep | Global Guidance" };

export default async function Page() {
  await requirePosition(["student_counsellor", "jr_counsellor_tiktok"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Counsellor"
        title="Interview Preparation"
        description="Plan each student's interview, work through the checklist and log the outcome. Only you and admissions leadership can see your entries."
      />
      <InterviewWorkspace />
    </div>
  );
}
