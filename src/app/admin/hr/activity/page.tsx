import type { Metadata } from "next";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "HR Activity | Global Guidance" };

export default async function AdminHrActivityPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, action, entity_type, created_at")
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Audit trail"
        title="HR activity"
        description="Recent database audit events. Sensitive metadata and personal content are not displayed."
      />
      {error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Audit events could not be loaded. Review Admin database permissions.
        </p>
      ) : !data?.length ? (
        <EmptyState title="No audit events" description="Recorded changes will appear here when available." />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="divide-y divide-slate-100">
            {data.map((event) => (
              <article key={event.id} className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm font-semibold capitalize text-slate-800">
                  {event.action} <span className="font-normal text-slate-500">{event.entity_type.replaceAll("_", " ")}</span>
                </p>
                <time className="text-xs text-slate-500">
                  {new Date(event.created_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                </time>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
