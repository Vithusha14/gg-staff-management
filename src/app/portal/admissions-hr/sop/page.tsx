import type { Metadata } from "next";
import { SopWorkspace } from "@/components/portal/admissions-workspaces";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "SOP Review | Global Guidance" };

export default async function Page() {
  await requirePosition(["head_admissions_hr"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions"
        title="SOP Builder & Review"
        description="Review SOP drafts prepared by executives and counsellors, add reviewer notes and approve."
      />
      <SopWorkspace canDelete />
    </div>
  );
}
