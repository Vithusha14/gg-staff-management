import type { Metadata } from "next";
import Link from "next/link";
import { DbRepairPanel } from "@/components/admin/db-repair-panel";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { getStaffLiveRepairSql } from "@/lib/db/staff-live-repair-sql";

export const instant = false;

export const metadata: Metadata = { title: "Information | Global Guidance" };

export default async function AdminInformationPage() {
  await requireRole("admin");
  const repairSql = getStaffLiveRepairSql();
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Portal information"
        title="Information"
        description="Reference links to the current people, lead, and operations workspaces."
      />
      <DbRepairPanel sql={repairSql} />
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[
          ["Staff directory", "/admin/staff", "Profiles and employment status"],
          ["Lead centre", "/admin/leads", "Student enquiries and assignments"],
          ["HR overview", "/admin/hr", "People operations and HR activity"],
        ].map(([title, href, description]) => (
          <Link
            key={href}
            href={href}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-200 hover:shadow-md"
          >
            <h2 className="font-bold text-slate-900">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
          </Link>
        ))}
      </section>
    </div>
  );
}
