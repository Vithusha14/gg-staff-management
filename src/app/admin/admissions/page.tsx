import type { Metadata } from "next";
import { BookOpenCheck } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admissions | Global Guidance" };

export default async function AdminAdmissionsPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("admissions")
    .select("id, application_number, student_name, program, status, created_at")
    .order("created_at", { ascending: false })
    .limit(25);
  const { count, error: countError } = await supabase
    .from("admissions")
    .select("id", { count: "exact", head: true });

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admin-only module"
        title="Admissions"
        description="A read-only summary of admission records currently stored in the database."
      />
      {error || countError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Admission records could not be loaded. Review the Admin data policy.
        </p>
      ) : (
        <>
          <div className="max-w-sm">
            <MetricCard label="Admissions" value={count ?? 0} supportingText="Total admission records" icon={BookOpenCheck} tone="blue" />
          </div>
          {!data?.length ? (
            <EmptyState title="No admissions yet" description="Admission records will appear here when added through an approved workflow." />
          ) : (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr><th className="px-5 py-3">Application</th><th className="px-5 py-3">Student</th><th className="px-5 py-3">Program</th><th className="px-5 py-3">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.map((record) => (
                      <tr key={record.id}>
                        <td className="px-5 py-4 font-semibold text-slate-800">{record.application_number}</td>
                        <td className="px-5 py-4 text-slate-700">{record.student_name}</td>
                        <td className="px-5 py-4 text-slate-600">{record.program}</td>
                        <td className="px-5 py-4 capitalize text-slate-600">{record.status.replaceAll("_", " ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
