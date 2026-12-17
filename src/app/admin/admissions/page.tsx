import type { Metadata } from "next";
import { BookOpenCheck } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { AdmissionDirectory } from "@/components/admissions/admission-directory";
import { requireRole } from "@/lib/auth/server";
import { getAdmissionMetrics } from "@/lib/admissions/server";

export const instant = false;

export const metadata: Metadata = { title: "Admissions | Global Guidance" };

export default async function AdminAdmissionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const [metrics, params] = await Promise.all([
    getAdmissionMetrics(),
    searchParams,
  ]);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admin-only module"
        title="Admissions"
        description="Manage applications and review their current database status."
      />
      {!metrics.ok ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Admission metrics could not be loaded.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Total admissions" value={metrics.total} supportingText="Records in the database" icon={BookOpenCheck} tone="blue" />
          {metrics.statuses.slice(0, 3).map((item) => (
            <MetricCard key={item.status} label={item.status.replaceAll("_", " ")} value={item.count} supportingText="Current status" icon={BookOpenCheck} tone="navy" />
          ))}
        </div>
      )}
      <AdmissionDirectory searchParams={params} />
    </div>
  );
}
