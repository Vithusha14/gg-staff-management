import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { CreatePortalForm } from "@/components/admin/phase5-forms";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Application Portals | Global Guidance" };

export default async function AdminApplicationPortalsPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("application_portals")
    .select("id, portal_code, full_name, login_url, contact, commission_share")
    .order("portal_code");

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Masters"
        title="Application portals"
        description="UCAS, ApplyBoard, direct and other submission channels. Commission share is Admin-only."
      />
      {error ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Apply migration <code className="font-mono text-xs">20261215190000_universities_courses_applications_finance.sql</code>{" "}
          ({error.message}).
        </p>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <CreatePortalForm />
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Share</th>
                <th className="px-4 py-3">Contact</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No portals yet.
                  </td>
                </tr>
              ) : (
                (data ?? []).map((row) => (
                  <tr key={String(row.id)} className="border-b border-slate-100">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">
                      {String(row.portal_code)}
                    </td>
                    <td className="px-4 py-3">
                      {String(row.full_name)}
                      {row.login_url ? (
                        <a
                          href={String(row.login_url)}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 block text-xs text-sky-700 hover:underline"
                        >
                          Login URL
                        </a>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {row.commission_share == null ? "—" : String(row.commission_share)}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{String(row.contact ?? "—")}</td>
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
