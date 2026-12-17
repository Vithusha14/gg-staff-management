import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { CreateVisaCaseForm, UpdateVisaStageForm } from "@/components/portal/bd-simple-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Visa Processing | Global Guidance" };

export default async function BdVisaCasesPage() {
  await requirePosition(["head_bd_visa"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("visa_cases")
    .select("id, student_name, country, cas_visa_stage, remarks, updated_at")
    .order("updated_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="BD & Visa"
        title="Visa Processing"
        description="Track students from CAS through visa outcome."
      />
      <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
        <CreateVisaCaseForm />
        <div className="space-y-3">
          {error ? (
            <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
              {dbErrorMessage(error.message)}
            </p>
          ) : (data ?? []).length === 0 ? (
            <p className="rounded-2xl border border-[var(--border)] p-6 text-sm text-[var(--text-muted)]">
              No visa cases yet.
            </p>
          ) : (
            (data ?? []).map((c) => (
              <article
                key={String(c.id)}
                className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold">{String(c.student_name)}</h3>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {String(c.country ?? "Country not set")} ·{" "}
                      {String(c.cas_visa_stage).replace(/_/g, " ")}
                    </p>
                  </div>
                </div>
                {c.remarks ? (
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">{String(c.remarks)}</p>
                ) : null}
                <div className="mt-3">
                  <UpdateVisaStageForm
                    id={String(c.id)}
                    stage={String(c.cas_visa_stage)}
                  />
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
