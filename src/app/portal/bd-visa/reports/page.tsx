import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "BD Reports | Global Guidance" };

export default async function BdReportsPage() {
  await requirePosition(["head_bd_visa"]);
  const supabase = await createClient();
  const [partners, visas, logs, expenses] = await Promise.all([
    supabase.from("bd_partners").select("id", { count: "exact", head: true }),
    supabase.from("visa_cases").select("cas_visa_stage"),
    supabase.from("bd_daily_logs").select("leads_generated, field_visits, partners_contacted"),
    supabase.from("bd_expenses").select("amount, status"),
  ]);

  const stageCounts = new Map<string, number>();
  for (const row of visas.data ?? []) {
    const s = String((row as { cas_visa_stage?: string }).cas_visa_stage ?? "unknown");
    stageCounts.set(s, (stageCounts.get(s) ?? 0) + 1);
  }

  let leads = 0;
  let visits = 0;
  let contacted = 0;
  for (const row of logs.data ?? []) {
    leads += Number((row as { leads_generated?: number }).leads_generated ?? 0);
    visits += Number((row as { field_visits?: number }).field_visits ?? 0);
    contacted += Number((row as { partners_contacted?: number }).partners_contacted ?? 0);
  }

  let expenseTotal = 0;
  for (const row of expenses.data ?? []) {
    expenseTotal += Number((row as { amount?: number }).amount ?? 0);
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="BD & Visa"
        title="BD Performance Reports"
        description="Live rollups from partners, visa cases, daily logs and expenses. PDF export can be added on top of these queries."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Partners" value={partners.count ?? 0} />
        <Stat label="Leads from logs" value={leads} />
        <Stat label="Field visits" value={visits} />
        <Stat label="Expense total" value={expenseTotal} />
      </div>
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
        <h2 className="text-sm font-bold">Visa cases by stage</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {[...stageCounts.entries()].map(([stage, count]) => (
            <li key={stage} className="flex justify-between gap-3">
              <span className="capitalize">{stage.replace(/_/g, " ")}</span>
              <span className="font-bold tabular-nums">{count}</span>
            </li>
          ))}
          {stageCounts.size === 0 ? (
            <li className="text-[var(--text-muted)]">No visa case data.</li>
          ) : null}
        </ul>
        <p className="mt-4 text-xs text-[var(--text-muted)]">
          Partners contacted (from logs): {contacted}
        </p>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {label}
      </p>
      <p className="mt-2 text-2xl font-bold tabular-nums">{value.toLocaleString("en-LK")}</p>
    </div>
  );
}
