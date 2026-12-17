import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Visa Checklist | Global Guidance" };

const DEFAULT_ITEMS = [
  "Passport copy",
  "CAS letter",
  "TB test",
  "Financial evidence",
  "Academic documents",
  "Visa application form",
];

export default async function BdVisaChecklistPage() {
  await requirePosition(["head_bd_visa"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("visa_cases")
    .select("id, student_name, cas_visa_stage, checklist")
    .order("updated_at", { ascending: false })
    .limit(40);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="BD & Visa"
        title="Visa Checklist Engine"
        description="Per-case checklist JSON on visa cases. Standard template shown for cases without custom items."
      />
      {error ? (
        <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
      ) : (
        <div className="space-y-4">
          {(data ?? []).map((c) => {
            const raw = c.checklist;
            const items = Array.isArray(raw) && raw.length > 0 ? raw : DEFAULT_ITEMS;
            return (
              <article key={String(c.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
                <h3 className="font-bold">{String(c.student_name)}</h3>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {String(c.cas_visa_stage).replace(/_/g, " ")}
                </p>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[var(--text-secondary)]">
                  {items.map((item, idx) => (
                    <li key={idx}>{typeof item === "string" ? item : JSON.stringify(item)}</li>
                  ))}
                </ul>
              </article>
            );
          })}
          {(data ?? []).length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">Create visa cases to see checklists.</p>
          ) : null}
        </div>
      )}
    </div>
  );
}
