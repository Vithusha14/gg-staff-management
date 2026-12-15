import type { Metadata } from "next";
import Link from "next/link";
import { Code2, GitBranch, HeartPulse, ListTodo, Rocket } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Engineering Portal | Global Guidance" };

export default async function EngineeringOverviewPage() {
  await requirePosition(["software_engineer"]);
  const supabase = await createClient();
  const [projects, openIssues, prs, deploys, health] = await Promise.all([
    supabase.from("eng_projects").select("id", { count: "exact", head: true }).eq("status", "active"),
    supabase.from("eng_issues").select("id", { count: "exact", head: true }).in("status", ["open", "in_progress", "blocked"]),
    supabase.from("eng_pull_requests").select("id", { count: "exact", head: true }).in("status", ["open", "in_review"]),
    supabase.from("eng_deployments").select("id", { count: "exact", head: true }),
    supabase.from("eng_health_checks").select("id, status, service_name, checked_at").order("checked_at", { ascending: false }).limit(5),
  ]);

  const migrationHint =
    projects.error || openIssues.error
      ? "Apply migration 20261215180000_engineering_portal_tables.sql in Supabase."
      : null;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Software Engineer"
        title="Engineering Overview"
        description="Projects, issues, PRs, deployments and system health. Never store API keys, DB passwords or production secrets here."
      />
      {migrationHint ? (
        <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          {migrationHint}
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Active projects" value={projects.count ?? 0} supportingText="In progress" icon={Code2} tone="blue" />
        <MetricCard label="Open issues" value={openIssues.count ?? 0} supportingText="Bugs / tasks / features" icon={ListTodo} tone="cyan" />
        <MetricCard label="Open PRs" value={prs.count ?? 0} supportingText="Review queue" icon={GitBranch} tone="navy" />
        <MetricCard label="Deployments logged" value={deploys.count ?? 0} supportingText="All environments" icon={Rocket} tone="neutral" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
          <h2 className="text-sm font-bold">Quick links</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {[
              ["Projects", "/portal/engineering/projects"],
              ["Issues", "/portal/engineering/issues"],
              ["Pull requests", "/portal/engineering/pull-requests"],
              ["Deployments", "/portal/engineering/deployments"],
              ["Releases", "/portal/engineering/releases"],
              ["Health", "/portal/engineering/health"],
              ["Docs", "/portal/engineering/docs"],
              ["Reports", "/portal/engineering/reports"],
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
            <p className="mt-3 text-sm text-amber-800">{health.error.message}</p>
          ) : (health.data ?? []).length === 0 ? (
            <p className="mt-3 text-sm text-[var(--text-muted)]">No health checks yet.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {(health.data ?? []).map((row) => (
                <li key={String(row.id)} className="flex justify-between gap-3">
                  <span>{String(row.service_name)}</span>
                  <span className="capitalize font-semibold">{String(row.status)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
