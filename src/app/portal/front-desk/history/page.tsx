import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Visitor History | Global Guidance" };

export default async function Page() {
  await requirePosition(["front_desk"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("office_visitors")
    .select("id, visitor_name, category, time_in, time_out, purpose")
    .order("time_in", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Front Desk" title="Visitor History" description="Recent visitor records." />
      {error ? (
        <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="px-3 py-3">Name</th>
                <th className="px-3 py-3">Category</th>
                <th className="px-3 py-3">In</th>
                <th className="px-3 py-3">Out</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((row) => (
                <tr key={String(row.id)} className="border-b border-[var(--border)]">
                  <td className="px-3 py-3 font-medium">{String(row.visitor_name)}</td>
                  <td className="px-3 py-3 capitalize">{String(row.category)}</td>
                  <td className="px-3 py-3 text-xs">
                    {new Date(String(row.time_in)).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                  </td>
                  <td className="px-3 py-3 text-xs">
                    {row.time_out
                      ? new Date(String(row.time_out)).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
