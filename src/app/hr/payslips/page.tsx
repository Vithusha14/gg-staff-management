"use client";

import { useState } from "react";

type Payslip = {
  id: string;
  month: string;
  basic: number;
  allowances: number;
  deductions: number;
  status: "Approved" | "Paid";
};

const PAYSLIPS: Record<number, Payslip[]> = {};

const fmt = (n: number) => `Rs ${n.toLocaleString("en-LK")}`;

export default function HrPayslipsPage() {
  const currentYear = new Date().getFullYear();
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
    { label: "Monthly Salary", value: basic },
    { label: "Allowances", value: allowances },
    { label: "Deductions", value: deductions },
    { label: "Net Salary", value: net },
  ];

  const tabs = [
    { key: "payslips", label: "My Payslips" },
    { key: "salary", label: "Salary Details" },
    { key: "bank", label: "Bank Details" },
  ] as const;

  return (
    <div className="p-6 text-[var(--text-primary)]">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs tracking-widest text-[var(--text-muted)]">STAFF & HR</p>
          <h1 className="text-3xl font-bold">My Payslips</h1>
          <p className="text-[var(--text-muted)]">View and download your salary payslips.</p>
        </div>
        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-4 py-2"
        >
          {[currentYear, currentYear - 1, currentYear - 2].map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
            <p className="text-sm text-[var(--text-muted)]">{c.label}</p>
            <p className="text-2xl font-bold">{fmt(c.value)}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 flex gap-6 border-b border-[var(--border)]">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`pb-3 font-medium ${
              tab === t.key
                ? "border-b-2 border-sky-500 text-sky-700"
                : "text-[var(--text-secondary)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "payslips" && (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
            <h2 className="mb-4 text-lg font-semibold">Payslip History</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-[var(--text-muted)]">
                  <tr>
                    <th className="p-2">Month</th>
                    <th className="p-2">Net Salary</th>
                    <th className="p-2">Status</th>
                    <th className="p-2">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {list.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-3 text-[var(--text-secondary)]">
                        No payslips for {year} yet. A month appears here once the CEO approves that month&apos;s payroll.
                      </td>
                    </tr>
                  ) : (
                    list.map((p) => (
                      <tr key={p.id} className="border-t border-[var(--border)]">
                        <td className="p-2">{p.month}</td>
                        <td className="p-2">{fmt(p.basic + p.allowances - p.deductions)}</td>
                        <td className="p-2">{p.status}</td>
                        <td className="p-2">
                          <button onClick={() => setSelected(p)} className="text-indigo-400">View</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
            {selected ? (
              <div className="space-y-2">
                <h3 className="text-lg font-semibold">{selected.month} {year}</h3>
                <p>Basic: {fmt(selected.basic)}</p>
                <p>Allowances: {fmt(selected.allowances)}</p>
                <p>Deductions: {fmt(selected.deductions)}</p>
                <p className="font-bold">
                  Net: {fmt(selected.basic + selected.allowances - selected.deductions)}
                </p>
                <button
                  onClick={() => window.print()}
                  className="mt-3 rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-white hover:bg-sky-600"
                >
                  Download / Print
                </button>
              </div>
            ) : (
              <p className="text-[var(--text-muted)]">Choose a month to see the payslip.</p>
            )}
          </div>
        </div>
      )}

      {tab === "salary" && (
        <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 text-[var(--text-secondary)]">
          Salary details will appear here once payroll is connected.
        </div>
      )}
      {tab === "bank" && (
        <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 text-[var(--text-secondary)]">
          Bank details will appear here once payroll is connected.
        </div>
      )}
    </div>
  );
}