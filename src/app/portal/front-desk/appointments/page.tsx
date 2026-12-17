import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { AppointmentForm } from "@/components/portal/phase3-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Front Desk Appointments | Global Guidance" };

export default async function Page() {
  await requirePosition(["front_desk"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("office_appointments")
    .select("id, visitor_name, category, scheduled_at, status, notes")
    .order("scheduled_at", { ascending: true })
    .limit(60);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Front Desk" title="Appointment Management" description="Appointment calendar list for reception." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <AppointmentForm />
        <div className="space-y-3">
          {error ? (
            <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
          ) : (data ?? []).length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No appointments.</p>
          ) : (
            (data ?? []).map((row) => (
              <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
                <p className="font-bold">{String(row.visitor_name)}</p>
                <p className="mt-1 text-xs capitalize text-[var(--text-muted)]">
                  {String(row.category)} · {String(row.status)} ·{" "}
                  {new Date(String(row.scheduled_at)).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                </p>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
