"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Briefcase, Clock3, Coffee, Square } from "lucide-react";
import { checkOutTodayAction, setWorkStatusAction } from "@/app/presence-actions";
import { MONITORING_REFRESH_EVENT } from "@/lib/monitoring/policy";
import type { WorkStatus } from "@/lib/presence/types";

const STATUS_CHIPS: { id: WorkStatus; label: string }[] = [
  { id: "available", label: "At work" },
  { id: "busy", label: "Busy" },
  { id: "in_meeting", label: "In Meeting" },
  { id: "remote", label: "Remote" },
  { id: "at_vfs", label: "At VFS" },
  { id: "field_visit", label: "Field Visit" },
  { id: "lunch", label: "Lunch" },
  { id: "prayer", label: "Prayer" },
  { id: "break", label: "Break" },
];

function statusLabel(status: WorkStatus) {
  if (status === "checked_out") return "Checked out";
  if (status === "break") return "On break";
  if (status === "available") return "At work";
  return STATUS_CHIPS.find((s) => s.id === status)?.label ?? status;
}

function statusTone(status: WorkStatus) {
  if (status === "available") {
    return "border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:border-emerald-400/45 dark:bg-emerald-400/15 dark:text-emerald-200";
  }
  if (status === "break" || status === "lunch") {
    return "border-amber-500/40 bg-amber-500/15 text-amber-900 dark:border-amber-400/45 dark:bg-amber-400/15 dark:text-amber-100";
  }
  if (status === "checked_out") {
    return "border-rose-500/40 bg-rose-500/15 text-rose-800 dark:border-rose-400/45 dark:bg-rose-400/15 dark:text-rose-200";
  }
  return "border-sky-500/40 bg-sky-500/15 text-sky-900 dark:border-sky-400/45 dark:bg-sky-400/15 dark:text-sky-100";
}

export function AttendanceStatusControl({
  initialStatus,
  initialBranch,
  attendancePath,
  canCheckout,
}: {
  initialStatus: WorkStatus;
  initialBranch: string;
  attendancePath: string;
  canCheckout: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<WorkStatus>(initialStatus);
  const [branch, setBranch] = useState(initialBranch || "Colombo");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setStatus(initialStatus);
  }, [initialStatus]);

  useEffect(() => {
    setBranch(initialBranch || "Colombo");
  }, [initialBranch]);

  function apply(next: WorkStatus) {
    setMsg(null);
    start(async () => {
      const res = await setWorkStatusAction(next, { branch });
      if (res.ok) {
        setStatus(res.status);
        setBranch(res.branch);
        setMsg(
          next === "available"
            ? "Status set to At work."
            : next === "break"
              ? "Status set to On break."
              : res.message,
        );
        window.dispatchEvent(new Event(MONITORING_REFRESH_EVENT));
        router.refresh();
      } else {
        setMsg(res.message);
      }
    });
  }

  function startBreak() {
    apply("break");
  }

  function backToWork() {
    apply("available");
  }

  function checkOut() {
    setMsg(null);
    start(async () => {
      if (canCheckout) {
        const res = await checkOutTodayAction();
        if (res.ok) {
          setStatus(res.status);
          setBranch(res.branch);
        }
        setMsg(res.message);
      } else {
        const res = await setWorkStatusAction("checked_out", { branch });
        if (res.ok) {
          setStatus(res.status);
          setBranch(res.branch);
        }
        setMsg(res.ok ? "Status set to checked out." : res.message);
      }
      window.dispatchEvent(new Event(MONITORING_REFRESH_EVENT));
      router.refresh();
    });
  }

  const onBreak = status === "break" || status === "lunch";

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${statusTone(status)}`}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Clock3 className="size-3.5" aria-hidden />
        {statusLabel(status)}
      </button>

      {open ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default"
            aria-label="Close status menu"
            onClick={() => setOpen(false)}
          />
          <div
            role="dialog"
            aria-label="Attendance and status"
            className="absolute right-0 z-50 mt-2 w-[min(18.5rem,calc(100vw-1.5rem))] rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-3 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                <Clock3 className="size-4 text-sky-600" />
                Attendance &amp; Status
              </p>
              <Link href={attendancePath} className="text-xs font-semibold text-sky-700 hover:underline">
                Open page →
              </Link>
            </div>

            <div className="space-y-2">
              {onBreak ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={backToWork}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  <Briefcase className="size-4" />
                  Back to work
                </button>
              ) : (
                <button
                  type="button"
                  disabled={pending || status === "checked_out"}
                  onClick={startBreak}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-amber-600 text-sm font-semibold text-white hover:bg-amber-500 disabled:opacity-60"
                >
                  <Coffee className="size-4" />
                  Start Break
                </button>
              )}
              <button
                type="button"
                disabled={pending}
                onClick={checkOut}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-rose-600 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
              >
                <Square className="size-3.5 fill-current" />
                Check Out (file EOD)
              </button>
            </div>

            <p className="mb-2 mt-4 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Work status
            </p>
            <div className="flex flex-wrap gap-1.5">
              {STATUS_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  disabled={pending}
                  onClick={() => apply(chip.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    status === chip.id
                      ? "border-sky-500 bg-sky-500 text-white"
                      : "border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-sky-400"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <label className="mt-3 block">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Branch
              </span>
              <select
                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)]"
                value={branch}
                onChange={(e) => {
                  const nextBranch = e.target.value;
                  setBranch(nextBranch);
                  start(async () => {
                    const res = await setWorkStatusAction(status, { branch: nextBranch });
                    if (res.ok) {
                      setStatus(res.status);
                      setBranch(res.branch);
                    }
                    router.refresh();
                  });
                }}
              >
                {["Colombo", "Jaffna", "Kandy", "Remote"].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>

            {msg ? <p className="mt-2 text-[11px] font-medium text-[var(--text-secondary)]">{msg}</p> : null}
            <p className="mt-3 text-[10px] text-[var(--text-muted)]">
              Use Start Break / Back to work to toggle. Status syncs to admin dashboard.
            </p>
          </div>
        </>
      ) : null}
    </div>
  );
}
