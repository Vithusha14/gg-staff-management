import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { commonModulePaths, requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Operational Tasks | Global Guidance" };

export default async function CooOperationsPage() {
  const profile = await requirePosition(["coo"]);
  const paths = commonModulePaths(profile);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .select("id, title, status, priority, due_at, assigned_to")
    .in("status", ["todo", "in_progress", "blocked"])
    // Only tasks this COO owns or created - never other employees' personal task lists.
    .or(`assigned_to.eq.${profile.id},created_by.eq.${profile.id}`)
    .order("updated_at", { ascending: false })
    .limit(40);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="COO Portal"
        title="Operational Tasks"
        description="Open tasks assigned to or created by you. Use your task board for full create/edit workflows."
        action={
          <Link
            href={paths.taskBoard}
            className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-bold text-white hover:bg-sky-500"
          >
            Open my tasks
          </Link>
        }
      />
      {error ? (
        <p role="alert" className="text-sm text-rose-700">
          Tasks could not be loaded.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="px-4 py-3">Task</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Due</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-[var(--text-muted)]">
                    No open tasks.
                  </td>
                </tr>
              ) : (
                (data ?? []).map((t) => (
                  <tr key={String(t.id)} className="border-b border-[var(--border)]">
                    <td className="px-4 py-3 font-medium">{String(t.title ?? "Untitled")}</td>
                    <td className="px-4 py-3 capitalize">{String(t.status ?? "")}</td>
                    <td className="px-4 py-3 capitalize">{String(t.priority ?? "—")}</td>
                    <td className="px-4 py-3">
                      {t.due_at
                        ? new Date(String(t.due_at)).toLocaleDateString("en-LK", {
                            timeZone: "Asia/Colombo",
                          })
                        : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
