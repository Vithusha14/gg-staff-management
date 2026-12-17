import type { Metadata } from "next";
import Link from "next/link";
import { ApplicationCreateForm } from "@/components/portal/admissions-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { AdmissionsStatusTable } from "@/lib/positions/admissions-list";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "Applications Overview | Global Guidance" };

export default async function AdmissionsApplicationsPage() {
  await requirePosition(["head_admissions_hr"]);
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions"
        title="Student Applications Overview"
        description="Live student applications across all executives. Update status and notes, or open the Admin masters for universities and portals."
        action={
          <Link
            href="/admin/student-applications"
            className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:border-sky-400"
          >
            Admin applications
          </Link>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
        <ApplicationCreateForm />
        <AdmissionsStatusTable editable />
      </div>
    </div>
  );
}
