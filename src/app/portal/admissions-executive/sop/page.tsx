import type { Metadata } from "next";
import { SopWorkspace } from "@/components/portal/admissions-workspaces";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "SOP Builder | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions Executive"
        title="SOP Builder"
        description="Build a Statement of Purpose section by section, track review status and keep drafts per student."
      />
      <SopWorkspace canDelete />
    </div>
  );
}
