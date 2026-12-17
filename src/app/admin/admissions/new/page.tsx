import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { AdmissionForm } from "@/components/admissions/admission-form";
import { requireRole } from "@/lib/auth/server";
import { getAdmissionFormOptions } from "@/lib/admissions/server";

export const instant = false;

export const metadata: Metadata = { title: "New Admission | Global Guidance" };

export default async function NewAdmissionPage() {
  await requireRole("admin");
  const options = await getAdmissionFormOptions();
  return (
    <div className="space-y-5">
      <SectionHeading eyebrow="Admissions" title="Create admission" description="Add an application using the existing database fields." />
      {options.ok ? (
        <AdmissionForm leads={options.leads} staff={options.staff} />
      ) : (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Admission options could not be loaded. No record was created.
        </p>
      )}
    </div>
  );
}
