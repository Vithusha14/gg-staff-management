import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { EngDeploymentForm } from "@/components/portal/engineering-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { listEngProjects } from "@/lib/positions/eng-projects";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Deployments | Global Guidance" };

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const { projects } = await listEngProjects();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("eng_deployments")
    .select("id, environment, version_label, status, notes, deployed_at")
    .order("deployed_at", { ascending: false })
    .limit(60);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Engineering" title="Deployment Tracking" description="Record deployments by environment and version. Do not paste secrets or connection strings." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <EngDeploymentForm projects={projects.map((p) => ({ id: p.id, name: p.name }))} />
        <div className="space-y-3">
          {error ? <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p> : null}
          {(data ?? []).map((row) => (
            <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
              <p className="font-bold capitalize">
                {String(row.environment)} · {String(row.version_label ?? "unversioned")}
              </p>
              <p className="mt-1 text-xs capitalize text-[var(--text-muted)]">
                {String(row.status).replace(/_/g, " ")} ·{" "}
                {new Date(String(row.deployed_at)).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
              </p>
              {row.notes ? <p className="mt-2 text-[var(--text-secondary)]">{String(row.notes)}</p> : null}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
