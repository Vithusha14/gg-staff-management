import type { Metadata } from "next";
import { InterviewWorkspace } from "@/components/portal/admissions-workspaces";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "Interview Preparation | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions Executive"
        title="Interview Preparation"
        description="Schedule university interviews, track the preparation checklist and record outcomes."
      />
      <InterviewWorkspace />
    </div>
  );
}
