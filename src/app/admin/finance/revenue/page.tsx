import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { CreateRevenueForm } from "@/components/admin/phase5-forms";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Revenue | Global Guidance" };

export default async function AdminRevenuePage() {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("finance_revenue_entries")
    .select("id, entry_date, category, description, amount, currency, created_at")
    .order("entry_date", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Finance"
        title="Revenue review"
        description="Manual revenue entries for CEO oversight. No fabricated totals."
      />
      {error ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Apply Phase 5 migration ({error.message}).
        </p>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <CreateRevenueForm />
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Notes</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No revenue entries yet.
                  </td>
                </tr>
              ) : (
                (data ?? []).map((row) => (
                  <tr key={String(row.id)} className="border-b border-slate-100">
                    <td className="px-4 py-3">{String(row.entry_date)}</td>
                    <td className="px-4 py-3 capitalize">{String(row.category)}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {String(row.currency)} {Number(row.amount).toLocaleString("en-LK")}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{String(row.description ?? "—")}</td>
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
