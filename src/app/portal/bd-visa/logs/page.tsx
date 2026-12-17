import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { BdDailyLogForm } from "@/components/portal/bd-simple-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Daily BD Logs | Global Guidance" };

export default async function BdLogsPage() {
  await requirePosition(["head_bd_visa"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bd_daily_logs")
    .select(
      "id, log_date, activity_summary, partners_contacted, leads_generated, field_visits, notes, author_id",
    )
    .order("log_date", { ascending: false })
    .limit(60);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="BD & Visa" title="Daily BD Logs" description="Record and review daily BD activity." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <BdDailyLogForm />
        <div className="space-y-3">
          {error ? (
            <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
          ) : (data ?? []).length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No logs yet.</p>
          ) : (
            (data ?? []).map((row) => (
              <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
                <p className="text-xs font-semibold text-[var(--text-muted)]">{String(row.log_date)}</p>
                <p className="mt-1 text-sm font-medium whitespace-pre-wrap">{String(row.activity_summary)}</p>
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  Partners {Number(row.partners_contacted)} · Leads {Number(row.leads_generated)} · Visits{" "}
                  {Number(row.field_visits)}
                </p>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
