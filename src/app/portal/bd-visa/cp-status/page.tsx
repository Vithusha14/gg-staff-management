import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";
import { CreateCpStatusForm } from "@/components/portal/cp-status-form";

export const instant = false;

export const metadata: Metadata = { title: "CP Status | Global Guidance" };

export default async function BdCpStatusPage() {
  await requirePosition(["head_bd_visa"]);
  const supabase = await createClient();
  const [statusRes, partnersRes] = await Promise.all([
    supabase
      .from("bd_cp_status")
      .select("id, student_name, cp_status, remarks, partner_id, updated_at")
      .order("updated_at", { ascending: false })
      .limit(80),
    supabase.from("bd_partners").select("id, name").eq("status", "active").order("name"),
  ]);

  const partnerNames = new Map(
    (partnersRes.data ?? []).map((p) => [String(p.id), String(p.name)]),
  );

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="BD & Visa"
        title="CP Status Tracking"
        description="Commercial / confirmation progress status for partner-linked students."
      />
      <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
        <CreateCpStatusForm
          partners={(partnersRes.data ?? []).map((p) => ({
            id: String(p.id),
            name: String(p.name),
          }))}
        />
        <div className="space-y-3">
          {statusRes.error ? (
            <p className="text-sm text-amber-800">{dbErrorMessage(statusRes.error.message)}</p>
          ) : (statusRes.data ?? []).length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No CP status rows yet.</p>
          ) : (
            (statusRes.data ?? []).map((row) => (
              <article
                key={String(row.id)}
                className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4"
              >
                <p className="font-semibold">{String(row.student_name ?? "Unnamed")}</p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {partnerNames.get(String(row.partner_id ?? "")) ?? "No partner"} ·{" "}
                  {String(row.cp_status)}
                </p>
                {row.remarks ? (
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">{String(row.remarks)}</p>
                ) : null}
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
