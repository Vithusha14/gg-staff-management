import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { LeadDistributionPage as LeadDistributionView } from "@/components/leads/lead-distribution-page";
import {
  getLeadDistributionData,
  getDistributionPreview,
} from "@/lib/leads/distribution";

import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "Lead Distribution | Global Guidance" };

export default async function LeadDistributionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const params = await searchParams;
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] ?? "" : value ?? "";
  const [data, preview] = await Promise.all([
    getLeadDistributionData(),
    first(params.preview) === "1" ? getDistributionPreview() : Promise.resolve(null),
  ]);

  if (!data.ok) {
    return (
      <div className="lead-workspace lead-surface max-w-3xl space-y-4 rounded-xl border p-6" data-lead-workspace="distribution">
        <AlertTriangle aria-hidden="true" className="size-8 text-amber-400" />
        <div>
          <h2 className="text-xl font-bold text-slate-100">Lead Distribution</h2>
          <p className="mt-2 text-sm text-slate-300">
            {data.migrationRequired
              ? "The distribution database migration has not been applied yet."
              : "Distribution settings could not be loaded. Check the database connection and access policies."}
          </p>
        </div>
        {data.migrationRequired ? (
          <p className="rounded-lg border border-slate-700 bg-slate-900 p-3 font-mono text-xs text-slate-300">
            Apply supabase/migrations/20261205090000_lead_distribution.sql to enable this page.
          </p>
        ) : null}
        <Link href="/admin/leads/centre" className="lead-chip">Open Lead Centre</Link>
      </div>
    );
  }

  return (
    <LeadDistributionView
      data={data}
      preview={preview}
      notice={first(params.notice)}
      error={first(params.error)}
      trySource={first(params.try_source).slice(0, 100)}
      tryCourse={first(params.try_course).slice(0, 100)}
    />
  );
}