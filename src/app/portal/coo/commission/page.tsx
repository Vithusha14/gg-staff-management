import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Commission Tracking | Global Guidance" };

export default async function CooCommissionPage() {
  await requirePosition(["coo"]);
  const supabase = await createClient();
  const [ledger, expenses] = await Promise.all([
    supabase
      .from("commission_entries")
      .select(
        "id, student_name, expected_amount, received_amount, currency, status, notes, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("bd_expenses")
      .select("id, expense_date, category, amount, currency, status, description")
      .eq("commission_related", true)
      .order("expense_date", { ascending: false })
      .limit(20),
  ]);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="COO Portal"
        title="Commission Tracking"
        description="Expected-vs-received commission ledger (read). Full Admin edit stays under Finance — Management/Admin only."
      />
      <p className="text-sm text-[var(--text-secondary)]">
        Admin ledger:{" "}
        <Link href="/admin/finance/commission" className="font-semibold text-sky-700 hover:underline">
          /admin/finance/commission
        </Link>
      </p>
      {ledger.error ? (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          Apply migration{" "}
          <code className="font-mono text-xs">20261215190000_universities_courses_applications_finance.sql</code>
          . Showing BD commission-related expenses as fallback.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Expected</th>
                <th className="px-4 py-3">Received</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {(ledger.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-[var(--text-muted)]">
                    No commission ledger entries yet.
                  </td>
                </tr>
              ) : (
                (ledger.data ?? []).map((row) => (
                  <tr key={String(row.id)} className="border-b border-[var(--border)]">
                    <td className="px-4 py-3">{String(row.student_name ?? "—")}</td>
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
      )}

      {!expenses.error && (expenses.data ?? []).length > 0 ? (
        <section className="space-y-3">
          <h3 className="text-sm font-bold">Related BD expenses</h3>
          <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(expenses.data ?? []).map((row) => (
                  <tr key={String(row.id)} className="border-b border-[var(--border)]">
                    <td className="px-4 py-3">{String(row.expense_date)}</td>
                    <td className="px-4 py-3">{String(row.category)}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {String(row.currency)} {Number(row.amount).toLocaleString("en-LK")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
