import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { DocumentRegistryForm } from "@/components/portal/phase3-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Document Registry | Global Guidance" };

export default async function Page() {
  await requirePosition(["comms_coordinator"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_document_registry")
    .select("id, title, confidentiality, description, access_count, created_at")
    .order("created_at", { ascending: false })
    .limit(80);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Coordinator"
        title="Document Management"
        description="Confidentiality levels: Public, Restricted, Strictly Confidential."
      />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <DocumentRegistryForm />
        <div className="space-y-2">
          {error ? <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p> : null}
          {(data ?? []).map((row) => (
            <article key={String(row.id)} className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <p className="font-semibold">{String(row.title)}</p>
                <span className="text-[11px] font-bold uppercase text-sky-700">
                  {String(row.confidentiality).replace(/_/g, " ")}
                </span>
              </div>
              {row.description ? (
                <p className="mt-1 text-[var(--text-secondary)]">{String(row.description)}</p>
              ) : null}
              <p className="mt-1 text-xs text-[var(--text-muted)]">Access count: {Number(row.access_count)}</p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
