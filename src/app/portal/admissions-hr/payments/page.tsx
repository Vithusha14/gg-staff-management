import type { Metadata } from "next";
import { PaymentsWorkspace } from "@/components/portal/admissions-workspaces";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "Payment Overview | Global Guidance" };

export default async function Page() {
  await requirePosition(["head_admissions_hr"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions"
        title="Payment Overview"
        description="Fees and deposits recorded by the admissions team, with pending, received and overdue totals."
      />
      <PaymentsWorkspace />
    </div>
  );
}
