import type { Metadata } from "next";
import Link from "next/link";
import { ChartNoAxesCombined, Receipt, Scale, Wallet } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Finance Overview | Global Guidance" };

export default async function AdminFinancePage() {
  await requireRole("admin");
  const supabase = await createClient();
  const [commission, revenue, approvals, apps] = await Promise.all([
    supabase.from("commission_entries").select("expected_amount, received_amount, status"),
    supabase.from("finance_revenue_entries").select("amount"),
    supabase
      .from("ceo_approval_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    supabase.from("student_applications").select("id", { count: "exact", head: true }),
  ]);

  const expected = (commission.data ?? []).reduce(
    (sum, r) => sum + Number(r.expected_amount ?? 0),
    0,
  );
  const received = (commission.data ?? []).reduce(
    (sum, r) => sum + Number(r.received_amount ?? 0),
    0,
  );
  const revenueTotal = (revenue.data ?? []).reduce((sum, r) => sum + Number(r.amount ?? 0), 0);
  const schemaMissing = Boolean(
    commission.error || revenue.error || approvals.error,
  );

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Founder & CEO"
        title="Finance overview"
        description="Live commission, revenue and approval totals. Payroll remains linked to HR salary-sheet shells until payslip generation is connected."
      />
      {schemaMissing ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Apply migration <code className="font-mono text-xs">20261215190000_universities_courses_applications_finance.sql</code>.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Commission expected"
          value={`LKR ${expected.toLocaleString("en-LK")}`}
          supportingText="All ledger rows"
          icon={ChartNoAxesCombined}
          tone="blue"
        />
        <MetricCard
          label="Commission received"
          value={`LKR ${received.toLocaleString("en-LK")}`}
          supportingText="Received amounts"
          icon={Wallet}
          tone="cyan"
        />
        <MetricCard
          label="Revenue logged"
          value={`LKR ${revenueTotal.toLocaleString("en-LK")}`}
          supportingText="Finance revenue entries"
          icon={Receipt}
          tone="navy"
        />
        <MetricCard
          label="Pending CEO approvals"
          value={approvals.count ?? 0}
          supportingText={`${apps.count ?? 0} student applications`}
          icon={Scale}
          tone="neutral"
        />
      </div>
      <div className="flex flex-wrap gap-3">
        {[
          ["Commission ledger", "/admin/finance/commission"],
          ["Revenue entries", "/admin/finance/revenue"],
          ["CEO approvals", "/admin/finance/approvals"],
          ["Payroll overview", "/admin/finance/payroll"],
          ["Student applications", "/admin/student-applications"],
        ].map(([label, href]) => (
          <Link
            key={href}
            href={href}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm hover:border-sky-200 hover:text-sky-900"
          >
            {label}
          </Link>
        ))}
      </div>
    </div>
  );
}
