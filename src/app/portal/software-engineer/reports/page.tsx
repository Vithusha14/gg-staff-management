import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { ProgressBar } from "@/components/portal/status-pill";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Engineering Reports | Global Guidance" };

function tally<T>(rows: T[], pick: (row: T) => string) {
  const map = new Map<string, number>();
  for (const row of rows) {
    const key = pick(row);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return map;
}

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const supabase = await createClient();
  const [issues, prs, deploys, projects, docs] = await Promise.all([
    supabase.from("eng_issues").select("issue_type, status, severity, workflow_stage, due_date, resolved_at, created_at"),
    supabase.from("eng_pull_requests").select("status"),
    supabase.from("eng_deployments").select("environment, status"),
    supabase.from("eng_projects").select("name, status, progress_percent, workflow_stage"),
    supabase.from("eng_docs").select("category"),
  ]);

  const issueRows = (issues.data ?? []) as {
    issue_type: string | null;
    status: string | null;
    severity: string | null;
    workflow_stage: string | null;
    due_date: string | null;
    resolved_at: string | null;
    created_at: string | null;
  }[];
  const today = new Date().toISOString().slice(0, 10);
  const open = issueRows.filter((r) => !["done", "cancelled"].includes(String(r.status)));
  const overdue = open.filter((r) => r.due_date && r.due_date < today).length;
  const resolved = issueRows.filter((r) => r.status === "done");
  const resolveDays = resolved
    .filter((r) => r.resolved_at && r.created_at)
    .map((r) => (new Date(String(r.resolved_at)).getTime() - new Date(String(r.created_at)).getTime()) / 86_400_000);
  const avgResolve = resolveDays.length
    ? (resolveDays.reduce((a, b) => a + b, 0) / resolveDays.length).toFixed(1)
    : "—";

  const deployRows = (deploys.data ?? []) as { environment: string | null; status: string | null }[];
  const deployOk = deployRows.filter((r) => r.status === "success").length;
  const failed = deployRows.filter((r) => r.status === "failed" || r.status === "rolled_back").length;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Engineering"
        title="Engineering Reports"
        description="Rollups from issues, workflow stages, pull requests, deployments, projects and documentation."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total issues" value={issueRows.length} />
        <Stat label="Open issues" value={open.length} />
        <Stat label="Overdue" value={overdue} />
        <Stat label="Avg. days to resolve" value={avgResolve} />
        <Stat label="Total PRs" value={(prs.data ?? []).length} />
        <Stat label="Successful deploys" value={deployOk} />
        <Stat label="Failed / rolled back" value={failed} />
        <Stat label="Docs written" value={(docs.data ?? []).length} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Rollup title="Issues by type" rows={tally(issueRows, (r) => String(r.issue_type ?? "task"))} />
        <Rollup title="Issues by status" rows={tally(issueRows, (r) => String(r.status ?? "open"))} />
        <Rollup title="Issues by workflow stage" rows={tally(issueRows, (r) => String(r.workflow_stage ?? "backlog"))} />
        <Rollup
          title="Open bugs by severity"
          rows={tally(
            open.filter((r) => r.issue_type === "bug"),
            (r) => String(r.severity ?? "unrated"),
          )}
        />
        <Rollup title="PRs by status" rows={tally((prs.data ?? []) as { status: string }[], (r) => String(r.status ?? "open"))} />
        <Rollup title="Deployments by environment" rows={tally(deployRows, (r) => String(r.environment ?? "production"))} />
        <Rollup title="Docs by type" rows={tally((docs.data ?? []) as { category: string }[], (r) => String(r.category ?? "other"))} />
      </div>
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
        <h2 className="text-sm font-bold">Project progress</h2>
        <ul className="mt-3 space-y-3 text-sm">
          {(projects.data ?? []).length === 0 ? <li className="text-[var(--text-muted)]">No projects.</li> : null}
          {(projects.data ?? []).map((p) => (
            <li key={String(p.name)}>
              <div className="mb-1 flex justify-between gap-3">
                <span className="font-medium">{String(p.name)}</span>
                <span className="tabular-nums text-xs font-bold">{Number(p.progress_percent ?? 0)}%</span>
              </div>
              <ProgressBar value={Number(p.progress_percent ?? 0)} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

function Rollup({ title, rows }: { title: string; rows: Map<string, number> }) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
      <h2 className="text-sm font-bold">{title}</h2>
      <ul className="mt-3 space-y-2 text-sm">
        {[...rows.entries()].map(([k, v]) => (
          <li key={k} className="flex justify-between gap-3 capitalize">
            <span>{k.replace(/_/g, " ")}</span>
            <span className="font-bold tabular-nums">{v}</span>
          </li>
        ))}
        {rows.size === 0 ? <li className="text-[var(--text-muted)]">No data.</li> : null}
      </ul>
    </section>
  );
}
