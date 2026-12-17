import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { BdExpenseForm } from "@/components/portal/bd-simple-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "BD Expenses | Global Guidance" };

export default async function BdExpensesPage() {
  await requirePosition(["head_bd_visa"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bd_expenses")
    .select("id, expense_date, category, amount, currency, status, commission_related, description")
    .order("expense_date", { ascending: false })
    .limit(80);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="BD & Visa"
        title="Commission & Expenses Tracker"
        description="Log BD expenses and flag commission-related items."
      />
      <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
        <BdExpenseForm />
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          {error ? (
            <p className="p-4 text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
          ) : (
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="px-3 py-3">Date</th>
                  <th className="px-3 py-3">Category</th>
                  <th className="px-3 py-3">Amount</th>
                  <th className="px-3 py-3">Commission</th>
                  <th className="px-3 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((row) => (
                  <tr key={String(row.id)} className="border-b border-[var(--border)]">
                    <td className="px-3 py-3">{String(row.expense_date)}</td>
                    <td className="px-3 py-3">{String(row.category)}</td>
                    <td className="px-3 py-3 tabular-nums">
                      {String(row.currency)} {Number(row.amount).toLocaleString("en-LK")}
                    </td>
                    <td className="px-3 py-3">{row.commission_related ? "Yes" : "No"}</td>
                    <td className="px-3 py-3 capitalize">{String(row.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
