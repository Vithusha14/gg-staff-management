"use client";

import { useState, type ReactNode } from "react";
import { CalendarPlus, Download, X } from "lucide-react";

/**
 * Small client-side helpers. The actual page content is rendered on the
 * server and passed in as props, so these only handle interaction.
 */

type TabId = "mine" | "approvals" | "register";

export function LeaveTabs({
  approvalsBadge,
  mine,
  approvals,
  register,
}: {
  approvalsBadge: number;
  mine: ReactNode;
  approvals: ReactNode;
  register: ReactNode;
}) {
  const [tab, setTab] = useState<TabId>("mine");

  const tabs: { id: TabId; label: string; badge?: number }[] = [
    { id: "mine", label: "My leave" },
    { id: "approvals", label: "Approvals", badge: approvalsBadge > 0 ? approvalsBadge : undefined },
    { id: "register", label: "Leave Register & balances" },
  ];

  return (
    <div className="space-y-5">
      <div role="tablist" className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
                active
                  ? "border-sky-400 bg-sky-500 text-white"
                  : "border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              {t.label}
              {t.badge ? (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-amber-400 px-1 text-[11px] font-bold text-slate-900">
                  {t.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" hidden={tab !== "mine"}>
        {mine}
      </div>
      <div role="tabpanel" hidden={tab !== "approvals"}>
        {approvals}
      </div>
      <div role="tabpanel" hidden={tab !== "register"}>
        {register}
      </div>
    </div>
  );
}

export function ApplyPanel({ note, children }: { note: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-600"
        >
          {open ? <X className="h-4 w-4" /> : <CalendarPlus className="h-4 w-4" />}
          {open ? "Close form" : "Apply for leave"}
        </button>
        <p className="text-xs text-[var(--text-muted)]">{note}</p>
      </div>
      {open ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4">{children}</div>
      ) : null}
    </div>
  );
}

function csvCell(value: string) {
  // Prevent spreadsheet formula injection, then quote.
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function DownloadCsvButton({
  filename,
  header,
  rows,
}: {
  filename: string;
  header: string[];
  rows: string[][];
}) {
  function download() {
    const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <button
      type="button"
      onClick={download}
      disabled={rows.length === 0}
      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Download className="h-3.5 w-3.5" />
      Download CSV
    </button>
  );
}