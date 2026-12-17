import type { Metadata } from "next";
import { ApplicationCreateForm } from "@/components/portal/admissions-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { AdmissionsStatusTable } from "@/lib/positions/admissions-list";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "Applications | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions Executive"
        title="Application Management"
        description="Create applications and move them through the status workflow. Students see their own status."
      />
      <div className="grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
        <ApplicationCreateForm />
        <AdmissionsStatusTable editable />
      </div>
    </div>
  );
}
