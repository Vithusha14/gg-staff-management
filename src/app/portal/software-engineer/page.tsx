import { dbErrorMessage } from "@/lib/db-errors";
import { EmployeeOverview } from "@/components/portal/employee-overview";
import type { Metadata } from "next";
import Link from "next/link";
import { Bug, Code2, GitBranch, HeartPulse, ListTodo, Rocket, TestTube2, TriangleAlert } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { StatusPill } from "@/components/portal/status-pill";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Software Engineer Workspace | Global Guidance" };
export const instant = false;

const OPEN = ["open", "in_progress", "in_review", "blocked"];

export default async function EngineeringOverviewPage() {
  const profile = await requirePosition(["software_engineer"]);
  const supabase = await createClient();
  const head = { count: "exact", head: true } as const;
  const [projects, openBugs, criticalBugs, testing, prs, deploys, health, recent, lastDeploy] = await Promise.all([
    supabase.from("eng_projects").select("id", head).eq("status", "active"),
    supabase.from("eng_issues").select("id", head).eq("issue_type", "bug").in("status", OPEN),
    supabase.from("eng_issues").select("id", head).in("severity", ["critical", "high"]).in("status", OPEN),
    supabase.from("eng_issues").select("id", head).eq("workflow_stage", "testing").in("status", OPEN),
    supabase.from("eng_pull_requests").select("id", head).in("status", ["open", "in_review"]),
    supabase.from("eng_deployments").select("id", head),
    supabase
      .from("eng_health_checks")
      .select("id, status, service_name, checked_at")
      .order("checked_at", { ascending: false })
      .limit(5),
    supabase
      .from("eng_issues")
      .select("id, title, issue_type, priority, status, workflow_stage, updated_at")
      .in("status", OPEN)
      .order("updated_at", { ascending: false })
      .limit(6),
    supabase
      .from("eng_deployments")
      .select("environment, version_label, status, deployed_at")
      .order("deployed_at", { ascending: false })
      .limit(1),
  ]);

  const migrationHint =
    projects.error || openBugs.error
      ? "Apply migration 20261216090000_final_position_portal_completion.sql (and the earlier engineering migration) in Supabase."
      : null;

  const last = lastDeploy.data?.[0];

  return (
    <div className="space-y-6">
      <EmployeeOverview profile={profile} />
      <SectionHeading
        eyebrow="Software Engineer"
        title="Engineering Workspace"
        description="Projects, repositories, bugs, development workflow, deployments and technical documentation. Never store API keys, DB passwords or production secrets here."
      />
      {migrationHint ? (
        <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          {migrationHint}
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Active projects" value={projects.count ?? 0} supportingText="In progress" icon={Code2} tone="blue" />
        <MetricCard label="Open bugs" value={openBugs.count ?? 0} supportingText="Awaiting fix" icon={Bug} tone="cyan" />
        <MetricCard label="High / critical" value={criticalBugs.count ?? 0} supportingText="Needs attention" icon={TriangleAlert} tone="navy" />
        <MetricCard label="In testing" value={testing.count ?? 0} supportingText="Verification stage" icon={TestTube2} tone="neutral" />
        <MetricCard label="Open PRs" value={prs.count ?? 0} supportingText="Review queue" icon={GitBranch} tone="blue" />
        <MetricCard label="Deployments logged" value={deploys.count ?? 0} supportingText={last ? `Last: ${String(last.environment)} ${String(last.version_label ?? "")}`.trim() : "None yet"} icon={Rocket} tone="cyan" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
          <div className="flex items-center gap-2">
            <ListTodo className="size-4 text-sky-600" aria-hidden />
            <h2 className="text-sm font-bold">Open work</h2>
          </div>
          {(recent.data ?? []).length === 0 ? (
            <p className="mt-3 text-sm text-[var(--text-muted)]">No open issues.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {(recent.data ?? []).map((row) => (
                <li key={String(row.id)} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{String(row.title)}</span>
                  <span className="flex gap-1.5">
                    <StatusPill value={String(row.priority)} />
                    <StatusPill value={String(row.workflow_stage)} tone="info" />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {[
              ["Projects", "/portal/software-engineer/projects"],
              ["Repositories", "/portal/software-engineer/repositories"],
              ["Bugs & tasks", "/portal/software-engineer/issues"],
              ["Workflow board", "/portal/software-engineer/workflow"],
              ["Pull requests", "/portal/software-engineer/pull-requests"],
              ["Deployments", "/portal/software-engineer/deployments"],
              ["Releases", "/portal/software-engineer/releases"],
              ["Health", "/portal/software-engineer/health"],
              ["Docs", "/portal/software-engineer/docs"],
              ["Reports", "/portal/software-engineer/reports"],
            ].map(([label, href]) => (
              <Link key={href} href={href} className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:border-sky-400">
                {label}
              </Link>
            ))}
          </div>
        </section>
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
          <div className="flex items-center gap-2">
            <HeartPulse className="size-4 text-sky-600" aria-hidden />
            <h2 className="text-sm font-bold">Recent health checks</h2>
          </div>
          {health.error ? (
            <p className="mt-3 text-sm text-amber-800">{dbErrorMessage(health.error.message)}</p>
          ) : (health.data ?? []).length === 0 ? (
            <p className="mt-3 text-sm text-[var(--text-muted)]">No health checks yet.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {(health.data ?? []).map((row) => (
                <li key={String(row.id)} className="flex items-center justify-between gap-3">
                  <span>{String(row.service_name)}</span>
                  <StatusPill value={String(row.status)} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
