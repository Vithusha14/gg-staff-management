import type { Metadata } from "next";
import Link from "next/link";
import { GitBranch } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { LEAD_STATUSES, getLeadStatusLabel } from "@/lib/leads/types";

export const instant = false;

export const metadata: Metadata = { title: "Lead Pipeline | Global Guidance" };

export default async function LeadPipelinePage() {
  await requireRole("admin");
  const supabase = await createClient();
  const results = await Promise.all(
    LEAD_STATUSES.map((status) =>
      supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("status", status),
    ),
  );
  const failed = results.some((result) => result.error);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Lead stages"
        title="Pipeline"
        description="Counts grouped by the status values defined in the current database schema."
      />
      {failed ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Pipeline data could not be loaded. Review the database connection and policies.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {LEAD_STATUSES.map((status, index) => (
            <MetricCard
              key={status}
              label={getLeadStatusLabel(status)}
              value={results[index].count ?? 0}
              supportingText="Leads currently in this database status"
              icon={GitBranch}
              tone={index % 2 === 0 ? "blue" : "cyan"}
            />
          ))}
        </div>
      )}
      <Link href="/admin/leads" className="inline-flex text-sm font-bold text-sky-800 hover:text-sky-950">
        Return to lead centre
      </Link>
    </div>
  );
}
