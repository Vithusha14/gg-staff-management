import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { MetricCard } from "@/components/dashboard/metric-card";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { UsersRound, Wallet } from "lucide-react";

export const instant = false;

export const metadata: Metadata = { title: "Payroll Overview | Global Guidance" };

export default async function AdminPayrollPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const [staff, active] = await Promise.all([
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .neq("role", "admin")
      .neq("role", "student"),
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("employment_status", "active")
      .neq("role", "student"),
  ]);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Founder & CEO"
        title="Payroll overview"
        description="Company-wide payroll visibility. Detailed payslip generation still uses the existing HR salary-sheet / payslip shells — not duplicated here."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <MetricCard
          label="Staff profiles"
          value={staff.count ?? 0}
          supportingText="Non-admin / non-student"
          icon={UsersRound}
          tone="blue"
        />
        <MetricCard
          label="Active employment"
          value={active.count ?? 0}
          supportingText="employment_status = active"
          icon={Wallet}
          tone="cyan"
        />
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900">Payroll tools</h3>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Monthly salary sheets and personal payslips remain in HR. This page is the CEO
          entry point — it does not invent payroll amounts without a payslip table.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/hr/salary-sheet"
            className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-bold text-white hover:bg-sky-500"
          >
            Salary sheet notice
          </Link>
          <Link
            href="/hr/payslips"
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-800 hover:border-sky-200"
          >
            Payslip shell
          </Link>
          <Link
            href="/portal/coo/payroll"
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-800 hover:border-sky-200"
          >
            COO payroll view
          </Link>
        </div>
      </section>
    </div>
  );
}
