import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { EngReleaseForm } from "@/components/portal/engineering-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { listEngProjects } from "@/lib/positions/eng-projects";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Releases | Global Guidance" };

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const { projects } = await listEngProjects();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("eng_releases")
    .select("id, version, changelog, released_at")
    .order("released_at", { ascending: false })
    .limit(40);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Engineering" title="Release Management" description="Release history and technical change notes." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <EngReleaseForm projects={projects.map((p) => ({ id: p.id, name: p.name }))} />
        <div className="space-y-3">
          {error ? <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p> : null}
          {(data ?? []).map((row) => (
            <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
              <p className="font-bold">{String(row.version)}</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {new Date(String(row.released_at)).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
              </p>
              {row.changelog ? (
                <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">{String(row.changelog)}</p>
              ) : null}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
