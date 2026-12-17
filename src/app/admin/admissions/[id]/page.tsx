import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdmissionForm } from "@/components/admissions/admission-form";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { getAdmission, getAdmissionFormOptions, getAdmissionHistory } from "@/lib/admissions/server";

export const instant = false;

export const metadata: Metadata = { title: "Admission Details | Global Guidance" };

export default async function AdmissionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("admin");
  const { id } = await params;
  const [admission, options, history] = await Promise.all([
    getAdmission(id),
    getAdmissionFormOptions(),
    getAdmissionHistory(id),
  ]);
  if (!admission) notFound();

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Admissions" title={`Application ${admission.application_number}`} description="Update the application and review database-recorded change history." />
      {!options.ok ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Admission options could not be loaded. The record was not changed.
        </p>
      ) : (
        <AdmissionForm admission={admission} leads={options.leads} staff={options.staff} />
      )}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="font-bold text-slate-900">Change history</h3>
        <p className="mt-1 text-xs text-slate-500">The database audit trigger records action and changed field names.</p>
        {!history.ok ? (
          <p role="alert" className="mt-4 text-sm text-red-700">Change history could not be loaded.</p>
        ) : history.rows.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No audit entries are available for this application.</p>
        ) : (
          <ol className="mt-4 space-y-3">
            {history.rows.map((row) => {
              const metadata =
                row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
                  ? row.metadata as Record<string, unknown>
                  : {};
              const changedFields = Array.isArray(metadata.changed_fields)
                ? metadata.changed_fields.filter((field): field is string => typeof field === "string")
                : [];
              return (
                <li key={row.id} className="border-l-2 border-sky-200 pl-3">
                  <p className="text-sm font-semibold capitalize text-slate-800">{row.action.replaceAll("_", " ")}</p>
                  <p className="text-xs text-slate-500">
                    {new Date(row.created_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                    {changedFields.length ? ` · ${changedFields.join(", ")}` : ""}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
