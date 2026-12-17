"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  CircleMinus,
  CirclePlus,
  Download,
  Landmark,
  Wallet,
} from "lucide-react";

export const instant = false;

type Payslip = {
  id: string;
  month: string;
  basic: number;
  allowances: number;
  deductions: number;
  status: "Approved" | "Paid" | "Pending";
};

const PAYSLIPS: Record<number, Payslip[]> = {};

const fmt = (n: number) =>
  `Rs ${n.toLocaleString("en-LK", { maximumFractionDigits: 0 })}`;

export default function HrPayslipsPage() {
  const currentYear = new Date().getFullYear();
  const years = useMemo(
    () => [currentYear, currentYear - 1, currentYear - 2],
    [currentYear],
  );
  const [year, setYear] = useState(currentYear);
  const [tab, setTab] = useState<"payslips" | "salary" | "bank">("payslips");
  const [selected, setSelected] = useState<Payslip | null>(null);

  const list = PAYSLIPS[year] ?? [];
  const latest = list[0];
  const basic = latest?.basic ?? 0;
  const allowances = latest?.allowances ?? 0;
  const deductions = latest?.deductions ?? 0;
  const net = basic + allowances - deductions;

  const cards = [
    {
      label: "Monthly Salary",
      value: basic,
      icon: Wallet,
      tone: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    },
    {
      label: "Allowances",
      value: allowances,
      icon: CirclePlus,
      tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    },
    {
      label: "Deductions",
      value: deductions,
      icon: CircleMinus,
      tone: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    },
    {
      label: "Net Salary",
      value: net,
      icon: Landmark,
      tone: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
    },
  ] as const;

  const tabs = [
    { key: "payslips" as const, label: "My Payslips" },
    { key: "salary" as const, label: "Salary Details" },
    { key: "bank" as const, label: "Bank Details" },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">
            Staff &amp; HR
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            My Payslips
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            View and download your salary payslips.
          </p>
        </div>
        <label className="block">
          <span className="sr-only">Year</span>
          <select
            value={year}
            onChange={(e) => {
              setYear(Number(e.target.value));
              setSelected(null);
            }}
            className="h-11 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 text-sm font-semibold text-[var(--text-primary)] outline-none focus:border-sky-500"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    {card.label}
                  </p>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                    {fmt(card.value)}
                  </p>
                </div>
                <span
                  className={`inline-flex size-10 items-center justify-center rounded-full ${card.tone}`}
                >
                  <Icon className="size-5" aria-hidden />
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[var(--border)]">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 px-4 py-3 text-sm font-semibold transition ${
              tab === t.key
                ? "border-sky-500 text-sky-700 dark:text-sky-300"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "payslips" ? (
        <div className="grid gap-5 lg:grid-cols-[1.35fr_0.85fr]">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Payslip History
              </h2>
              <Link
                href="/hr/salary-sheet"
                className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-300"
              >
                Open salary sheet
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[28rem] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                    <th className="px-2 py-2.5 font-bold">Month</th>
                    <th className="px-2 py-2.5 font-bold">Net Salary</th>
                    <th className="px-2 py-2.5 font-bold">Status</th>
                    <th className="px-2 py-2.5 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {list.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-2 py-10 text-center text-sm text-[var(--text-muted)]"
                      >
                        No payslips for {year} yet. A month appears here once the CEO
                        approves that month&apos;s payment.
                      </td>
                    </tr>
                  ) : (
                    list.map((p) => {
                      const rowNet = p.basic + p.allowances - p.deductions;
                      const active = selected?.id === p.id;
                      return (
                        <tr
                          key={p.id}
                          className={`border-b border-[var(--border)] ${
                            active ? "bg-sky-500/10" : ""
                          }`}
                        >
                          <td className="px-2 py-3 font-medium text-[var(--text-primary)]">
                            {p.month}
                          </td>
                          <td className="px-2 py-3 tabular-nums text-[var(--text-primary)]">
                            {fmt(rowNet)}
                          </td>
                          <td className="px-2 py-3">
                            <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                              {p.status}
                            </span>
                          </td>
                          <td className="px-2 py-3">
                            <button
                              type="button"
                              onClick={() => setSelected(p)}
                              className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-300"
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <aside className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm sm:p-6">
            {selected ? (
              <div className="space-y-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Payslip preview
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                    {selected.month} {year}
                  </h3>
                </div>
                <dl className="space-y-2.5 text-sm">
                  <div className="flex justify-between gap-3 border-b border-[var(--border)] pb-2">
                    <dt className="text-[var(--text-muted)]">Basic</dt>
                    <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                      {fmt(selected.basic)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-[var(--border)] pb-2">
                    <dt className="text-[var(--text-muted)]">Allowances</dt>
                    <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                      {fmt(selected.allowances)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-[var(--border)] pb-2">
                    <dt className="text-[var(--text-muted)]">Deductions</dt>
                    <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                      {fmt(selected.deductions)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 pt-1">
                    <dt className="font-bold text-[var(--text-primary)]">Net</dt>
                    <dd className="text-base font-bold tabular-nums text-[var(--text-primary)]">
                      {fmt(
                        selected.basic + selected.allowances - selected.deductions,
                      )}
                    </dd>
                  </div>
                </dl>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 text-sm font-bold text-white hover:bg-sky-500"
                >
                  <Download className="size-4" aria-hidden />
                  Download / Print
                </button>
              </div>
            ) : (
              <div className="flex h-full min-h-[14rem] flex-col items-center justify-center text-center">
                <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                  <Wallet className="size-6" aria-hidden />
                </span>
                <p className="mt-3 text-sm font-medium text-[var(--text-secondary)]">
                  Choose a month to see the payslip.
                </p>
              </div>
            )}
          </aside>
        </div>
      ) : null}

      {tab === "salary" ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="inline-flex size-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-300">
              <Building2 className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Salary Details
              </h2>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Basic pay, allowances and contract components will appear here once
                payroll is connected.
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {tab === "bank" ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="inline-flex size-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
              <Landmark className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Bank Details
              </h2>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Bank account details for salary transfer will appear here once payroll
                is connected.
              </p>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
