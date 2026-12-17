import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { VisitorCheckInForm, VisitorCheckoutButton } from "@/components/portal/phase3-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Visitor Log | Global Guidance" };

export default async function Page() {
  await requirePosition(["front_desk"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("office_visitors")
    .select("id, visitor_name, category, purpose, phone, time_in, time_out")
    .order("time_in", { ascending: false })
    .limit(60);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Front Desk" title="Visitor Log" description="Student, parent, partner, vendor and other visitors with time in / out." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <VisitorCheckInForm />
        <div className="space-y-3">
          {error ? (
            <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
          ) : (data ?? []).length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No visitors logged.</p>
          ) : (
            (data ?? []).map((row) => (
              <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold">{String(row.visitor_name)}</h3>
                    <p className="mt-1 text-xs capitalize text-[var(--text-muted)]">
                      {String(row.category)} · In{" "}
                      {new Date(String(row.time_in)).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                      {row.time_out
                        ? ` · Out ${new Date(String(row.time_out)).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}`
                        : ""}
                    </p>
                    {row.purpose ? <p className="mt-1 text-sm">{String(row.purpose)}</p> : null}
                  </div>
                  {!row.time_out ? <VisitorCheckoutButton id={String(row.id)} /> : null}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
