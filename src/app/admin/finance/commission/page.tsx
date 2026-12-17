import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { CreateCommissionForm } from "@/components/admin/phase5-forms";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Commission | Global Guidance" };

export default async function AdminCommissionPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const [entries, universities, portals] = await Promise.all([
    supabase
      .from("commission_entries")
      .select(
        "id, student_name, expected_amount, received_amount, currency, status, notes, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("universities").select("id, name").order("name"),
    supabase.from("application_portals").select("id, portal_code, full_name").order("portal_code"),
  ]);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Finance"
        title="Commission ledger"
        description="Expected vs received commission. Editable by Management/Admin only."
      />
      {entries.error ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Apply Phase 5 migration ({entries.error.message}).
        </p>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <CreateCommissionForm
          universities={(universities.data ?? []).map((u) => ({
            id: String(u.id),
            label: String(u.name),
          }))}
          portals={(portals.data ?? []).map((p) => ({
            id: String(p.id),
            label: `${p.portal_code} — ${p.full_name}`,
          }))}
        />
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Expected</th>
                <th className="px-4 py-3">Received</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {(entries.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No commission entries yet.
                  </td>
                </tr>
              ) : (
                (entries.data ?? []).map((row) => (
                  <tr key={String(row.id)} className="border-b border-slate-100">
                    <td className="px-4 py-3">
                      <p className="font-medium">{String(row.student_name ?? "—")}</p>
                      <p className="text-xs text-slate-500">{String(row.notes ?? "")}</p>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {String(row.currency)} {Number(row.expected_amount).toLocaleString("en-LK")}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {String(row.currency)} {Number(row.received_amount).toLocaleString("en-LK")}
                    </td>
                    <td className="px-4 py-3 capitalize">{String(row.status)}</td>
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
