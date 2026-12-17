import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CounsellingForm } from "@/components/counselling/counselling-form";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { getCounsellingFormOptions, getCounsellingHistory, getCounsellingRecord } from "@/lib/counselling/server";

export const instant = false;

export const metadata: Metadata = { title: "Counselling Session | Global Guidance" };

export default async function CounsellingSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("admin");
  const { id } = await params;
  const [record, options, history] = await Promise.all([
    getCounsellingRecord(id),
    getCounsellingFormOptions(),
    getCounsellingHistory(id),
  ]);
  if (!record) notFound();

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Counselling" title="Session details" description="Update session notes and inspect audit history." />
      {!options.ok ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Counselling options could not be loaded. No session was changed.</p>
      ) : (
        <CounsellingForm record={record} leads={options.leads} admissions={options.admissions} staff={options.staff} />
      )}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="font-bold text-slate-900">Change history</h3>
        {!history.ok ? (
          <p role="alert" className="mt-3 text-sm text-red-700">Change history could not be loaded.</p>
        ) : history.rows.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No audit entries are available.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {history.rows.map((row) => {
              const metadata =
                row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
                  ? row.metadata as Record<string, unknown>
                  : {};
              const fields = Array.isArray(metadata.changed_fields)
                ? metadata.changed_fields.filter((field): field is string => typeof field === "string")
                : [];
              return (
                <li key={row.id} className="border-l-2 border-sky-200 pl-3">
                  <p className="text-sm font-semibold capitalize text-slate-800">{row.action.replaceAll("_", " ")}</p>
                  <p className="text-xs text-slate-500">{new Date(row.created_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}{fields.length ? ` · ${fields.join(", ")}` : ""}</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
