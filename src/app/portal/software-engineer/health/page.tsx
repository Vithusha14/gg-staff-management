import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { EngHealthForm } from "@/components/portal/engineering-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "System Health | Global Guidance" };

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("eng_health_checks")
    .select("id, service_name, status, notes, checked_at")
    .order("checked_at", { ascending: false })
    .limit(50);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Engineering"
        title="System Health & Monitoring"
        description="Manual health status for CRM services. Do not store credentials, API keys or connection strings."
      />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <EngHealthForm />
        <div className="space-y-3">
          {error ? <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p> : null}
          {(data ?? []).map((row) => (
            <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <p className="font-bold">{String(row.service_name)}</p>
                <span className="text-xs font-semibold capitalize">{String(row.status)}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {new Date(String(row.checked_at)).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
              </p>
              {row.notes ? <p className="mt-2 text-[var(--text-secondary)]">{String(row.notes)}</p> : null}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
