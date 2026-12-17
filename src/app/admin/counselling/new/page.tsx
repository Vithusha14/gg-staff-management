import type { Metadata } from "next";
import { CounsellingForm } from "@/components/counselling/counselling-form";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { getCounsellingFormOptions } from "@/lib/counselling/server";

export const instant = false;

export const metadata: Metadata = { title: "New Counselling Session | Global Guidance" };

export default async function NewCounsellingSessionPage() {
  await requireRole("admin");
  const options = await getCounsellingFormOptions();
  return (
    <div className="space-y-5">
      <SectionHeading eyebrow="Counselling" title="New session" description="Record an appointment using supported schema fields." />
      {!options.ok ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Counselling options could not be loaded. No session was created.</p>
      ) : (
        <CounsellingForm leads={options.leads} admissions={options.admissions} staff={options.staff} />
      )}
    </div>
  );
}
