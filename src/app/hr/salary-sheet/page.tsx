import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Sheet, Wallet } from "lucide-react";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Salary Sheet | Global Guidance",
};

export default async function HrSalarySheetPage() {
  await requireRole("hr_manager");

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">
          Staff &amp; HR / Payroll
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Salary Sheet
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Monthly summary, adjustments and payout tracking.
        </p>
      </header>

      <div className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3.5">
        <AlertTriangle
          className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-300"
          aria-hidden
        />
        <p className="text-sm leading-6 text-amber-950 dark:text-amber-100">
          The salary sheet is for the CEO and COO. You can open your own payslips from{" "}
          <Link
            href="/hr/payslips"
            className="font-semibold underline underline-offset-2 hover:no-underline"
          >
            My Payslips
          </Link>
          .
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link
          href="/hr/payslips"
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-sky-600 px-5 text-sm font-bold text-white hover:bg-sky-500"
        >
          <Wallet className="size-4" aria-hidden />
          My payslips
        </Link>
      </div>

      <section className="rounded-3xl border border-[var(--border)] bg-[var(--bg-card)] px-6 py-16 text-center shadow-sm">
        <span className="mx-auto inline-flex size-14 items-center justify-center rounded-2xl bg-[var(--bg-elevated)] text-[var(--text-muted)]">
          <Sheet className="size-7" aria-hidden />
        </span>
        <h2 className="mt-4 text-lg font-bold text-[var(--text-primary)]">
          Salary sheet access restricted
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--text-muted)]">
          Full monthly payroll sheets are maintained by the CEO and COO. Personal payslip
          history remains available on My Payslips.
        </p>
      </section>
    </div>
  );
}
