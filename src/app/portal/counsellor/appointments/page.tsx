import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { AppointmentForm } from "@/components/portal/phase3-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Appointments | Global Guidance" };

export default async function Page() {
  const profile = await requirePosition(["student_counsellor", "jr_counsellor_tiktok"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("office_appointments")
    .select("id, visitor_name, scheduled_at, status, notes")
    .eq("assigned_to", profile.id)
    .order("scheduled_at", { ascending: true })
    .limit(40);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Counsellor" title="Appointment Booking" description="Book and track student appointments." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <AppointmentForm />
        <div className="space-y-3">
          {error ? (
            <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
          ) : (data ?? []).length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No appointments yet. Apply Phase 3 migration if tables are missing.</p>
          ) : (
            (data ?? []).map((row) => (
              <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
                <p className="font-semibold">{String(row.visitor_name)}</p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {new Date(String(row.scheduled_at)).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })} ·{" "}
                  {String(row.status)}
                </p>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
