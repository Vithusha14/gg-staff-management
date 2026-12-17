import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Payroll Overview | Global Guidance" };

export default async function CooPayrollPage() {
  await requirePosition(["coo"]);
  const supabase = await createClient();
  const { count } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("employment_status", "active")
    .neq("role", "student");

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="COO Portal"
        title="Payroll Overview"
        description="Authorized payroll visibility. Payslip generation stays on HR shells — not duplicated."
      />
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-6">
        <p className="text-sm leading-6 text-[var(--text-secondary)]">
          Active employment profiles:{" "}
          <span className="font-bold text-[var(--text-primary)]">{count ?? "—"}</span>
        </p>
        <p className="mt-3 text-sm leading-6 text-[var(--text-secondary)]">
          Company-wide payroll entry for Admin/CEO is at Finance → Payroll. Personal
          payslips remain under HR.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/admin/finance/payroll"
            className="inline-flex rounded-xl bg-sky-600 px-4 py-2 text-sm font-bold text-white hover:bg-sky-500"
          >
            Admin payroll overview
          </Link>
          <Link
            href="/hr/salary-sheet"
            className="inline-flex rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-semibold hover:border-sky-400"
          >
            Salary sheet notice
          </Link>
          <Link
            href="/hr/payslips"
            className="inline-flex rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-semibold hover:border-sky-400"
          >
            Payslip shell
          </Link>
        </div>
      </section>
    </div>
  );
}
