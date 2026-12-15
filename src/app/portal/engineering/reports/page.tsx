import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Engineering Reports | Global Guidance" };

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const supabase = await createClient();
  const [issues, prs, deploys] = await Promise.all([
    supabase.from("eng_issues").select("issue_type, status"),
    supabase.from("eng_pull_requests").select("status"),
    supabase.from("eng_deployments").select("environment, status"),
  ]);

  const issueByType = new Map<string, number>();
  const issueByStatus = new Map<string, number>();
  for (const row of issues.data ?? []) {
    const t = String((row as { issue_type?: string }).issue_type ?? "task");
    const s = String((row as { status?: string }).status ?? "open");
    issueByType.set(t, (issueByType.get(t) ?? 0) + 1);
    issueByStatus.set(s, (issueByStatus.get(s) ?? 0) + 1);
  }

  const prByStatus = new Map<string, number>();
  for (const row of prs.data ?? []) {
    const s = String((row as { status?: string }).status ?? "open");
    prByStatus.set(s, (prByStatus.get(s) ?? 0) + 1);
  }

  const deployOk = (deploys.data ?? []).filter((r) => (r as { status?: string }).status === "success").length;

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Engineering" title="Development Reports" description="Rollups from issues, PRs and deployments." />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Total issues" value={(issues.data ?? []).length} />
        <Stat label="Total PRs" value={(prs.data ?? []).length} />
        <Stat label="Successful deploys" value={deployOk} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Rollup title="Issues by type" rows={issueByType} />
        <Rollup title="Issues by status" rows={issueByStatus} />
        <Rollup title="PRs by status" rows={prByStatus} />
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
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
