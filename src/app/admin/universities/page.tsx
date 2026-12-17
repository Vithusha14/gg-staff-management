import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { CreateUniversityForm } from "@/components/admin/phase5-forms";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Universities | Global Guidance" };

export default async function AdminUniversitiesPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("universities")
    .select("id, name, country, city, status, direct_partner, commission_rate, updated_at")
    .order("name");

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Masters"
        title="Universities"
        description="University master records. Commission fields are Management/Admin only."
      />
      {error ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Apply migration <code className="font-mono text-xs">20261215190000_universities_courses_applications_finance.sql</code>{" "}
          ({error.message}).
        </p>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <CreateUniversityForm />
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">University</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Commission</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No universities yet.
                  </td>
                </tr>
              ) : (
                (data ?? []).map((row) => (
                  <tr key={String(row.id)} className="border-b border-slate-100">
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/universities/${row.id}`}
                        className="font-semibold text-sky-800 hover:underline"
                      >
                        {String(row.name)}
                      </Link>
                      {row.direct_partner ? (
                        <span className="ml-2 text-[10px] font-bold uppercase text-emerald-700">
                          Partner
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {[row.city, row.country].filter(Boolean).join(", ") || "—"}
                    </td>
                    <td className="px-4 py-3 capitalize">{String(row.status)}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {row.commission_rate == null ? "—" : String(row.commission_rate)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
