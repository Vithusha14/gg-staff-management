import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { BdExpenseForm } from "@/components/portal/bd-simple-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "BD Expense Claims | Global Guidance" };

export default async function Page() {
  const profile = await requirePosition(["bd_executive"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bd_expenses")
    .select("id, expense_date, category, amount, currency, status")
    .eq("author_id", profile.id)
    .order("expense_date", { ascending: false })
    .limit(50);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="BD Executive" title="Expense Claims" description="Log field and BD expenses." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <BdExpenseForm />
        <div className="space-y-2">
          {error ? <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p> : null}
          {(data ?? []).map((row) => (
            <article key={String(row.id)} className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-sm">
              <p className="font-semibold">
                {String(row.category)} · {String(row.currency)} {Number(row.amount).toLocaleString("en-LK")}
              </p>
              <p className="text-xs capitalize text-[var(--text-muted)]">
                {String(row.expense_date)} · {String(row.status)}
              </p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
