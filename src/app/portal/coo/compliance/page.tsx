import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Process Compliance | Global Guidance" };

export default async function CooCompliancePage() {
  await requirePosition(["coo"]);
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("hr_policy_acknowledgements")
    .select("id", { count: "exact", head: true });

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="COO Portal"
        title="Process Compliance"
        description="Policy acknowledgements and operational compliance signals from existing HR workflows."
      />
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-6">
        <p className="text-sm text-[var(--text-secondary)]">
          Policy acknowledgements on record:{" "}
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
      </div>
    </div>
  );
}
