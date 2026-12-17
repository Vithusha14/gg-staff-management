import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { EngStageMoveForm } from "@/components/portal/engineering-forms";
import { StatusPill } from "@/components/portal/status-pill";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { ENG_ISSUE_STAGES, ENG_PROJECT_STAGES, humanize } from "@/lib/positions/eng-constants";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Development Workflow | Global Guidance" };

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const supabase = await createClient();
  const [issues, projects] = await Promise.all([
    supabase
      .from("eng_issues")
      .select("id, title, issue_type, priority, severity, workflow_stage, status")
      .neq("status", "cancelled")
      .order("updated_at", { ascending: false })
      .limit(300),
    supabase.from("eng_projects").select("id, name, workflow_stage, status").neq("status", "archived"),
  ]);

  const rows = issues.data ?? [];
  const projectRows = projects.data ?? [];

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Engineering"
        title="Development Workflow"
        description="Backlog → Development → Code review → Testing → Staging → Released. Move work through the stages; status follows automatically."
      />
      {issues.error ? <p className="text-sm text-amber-800">{dbErrorMessage(issues.error.message)}</p> : null}

      <section aria-label="Issue pipeline" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {ENG_ISSUE_STAGES.map((stage) => {
          const column = rows.filter((r) => String(r.workflow_stage) === stage);
          return (
            <div key={stage} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-3">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wide">{humanize(stage)}</h3>
                <span className="rounded-full bg-slate-100 px-2 text-xs font-bold tabular-nums dark:bg-slate-700">
                  {column.length}
                </span>
              </div>
              <ul className="space-y-2">
                {column.length === 0 ? <li className="text-xs text-[var(--text-muted)]">Empty</li> : null}
                {column.map((r) => (
                  <li key={String(r.id)} className="space-y-2 rounded-xl border border-[var(--border)] p-2.5">
                    <p className="text-sm font-semibold leading-snug">{String(r.title)}</p>
                    <div className="flex flex-wrap gap-1">
                      <StatusPill value={String(r.issue_type)} tone="muted" />
                      <StatusPill value={String(r.priority)} />
                      {r.severity ? <StatusPill value={String(r.severity)} /> : null}
                    </div>
                    <EngStageMoveForm id={String(r.id)} stage={String(r.workflow_stage)} />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      <section aria-label="Project stages" className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
        <h3 className="text-sm font-bold">Project stages</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {ENG_PROJECT_STAGES.map((stage) => {
            const list = projectRows.filter((p) => String(p.workflow_stage) === stage);
            return (
              <div key={stage}>
                <p className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                  {humanize(stage)} ({list.length})
                </p>
                <ul className="mt-1 space-y-1 text-sm">
                  {list.map((p) => (
                    <li key={String(p.id)}>{String(p.name)}</li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
