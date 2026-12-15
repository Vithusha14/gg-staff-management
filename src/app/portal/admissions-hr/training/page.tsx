import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Training Management | Global Guidance" };

export default async function AdmissionsTrainingPage() {
  await requirePosition(["head_admissions_hr"]);
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("hr_policy_acknowledgements")
    .select("id", { count: "exact", head: true });

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="HR"
        title="Training Management"
        description="Policy acknowledgements are the current training compliance signal. Expanded training modules can build on this."
      />
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-6">
        <p className="text-sm text-[var(--text-secondary)]">
          Acknowledgements recorded:{" "}
          <span className="font-bold text-[var(--text-primary)]">
            {error ? "—" : (count ?? 0)}
          </span>
        </p>
        <Link
          href="/hr/policies"
          className="mt-4 inline-flex font-semibold text-sky-700 hover:underline dark:text-sky-300"
        >
          Open HR policies
        </Link>
      </section>
    </div>
  );
}
