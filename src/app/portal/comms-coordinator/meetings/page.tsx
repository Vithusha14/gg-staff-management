import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { AppointmentForm } from "@/components/portal/phase3-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Meetings | Global Guidance" };

export default async function Page() {
  const profile = await requirePosition(["comms_coordinator"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("office_appointments")
    .select("id, visitor_name, scheduled_at, status, notes")
    .or(`assigned_to.eq.${profile.id},created_by.eq.${profile.id}`)
    .order("scheduled_at", { ascending: true })
    .limit(40);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Coordinator" title="Key Meetings" description="Executive coordination appointments." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <AppointmentForm />
        <div className="space-y-3">
          {error ? <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p> : null}
          {(data ?? []).map((row) => (
            <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
              <p className="font-semibold">{String(row.visitor_name)}</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {new Date(String(row.scheduled_at)).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })} ·{" "}
                {String(row.status)}
              </p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
