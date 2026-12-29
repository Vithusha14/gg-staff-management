"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AlertTriangle, LogOut, X } from "lucide-react";
import {
  checkInAction,
  checkOutAction,
  type AttendanceActionState,
} from "@/app/attendance-actions";
import { MONITORING_REFRESH_EVENT } from "@/lib/monitoring/policy";

const initialState: AttendanceActionState = {};

function ActionMessage({ state }: { state: AttendanceActionState }) {
  if (!state.message) return null;
  return (
    <p
      role={state.status === "success" ? "status" : "alert"}
      className={
        state.status === "success"
          ? "text-sm text-emerald-700 dark:text-emerald-300"
          : "text-sm text-red-700 dark:text-red-300"
      }
    >
      {state.message}
    </p>
  );
}

export function CheckInControl() {
  const [state, formAction, isPending] = useActionState(checkInAction, initialState);
  return (
    <form action={formAction} className="space-y-2">
      <button
        type="submit"
        disabled={isPending}
        className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? "Checking in..." : "Check in"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

export function CheckOutControl({
  id,
  reportPending = false,
}: {
  id: string;
  reportPending?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, isPending] = useActionState(checkOutAction, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) cancelRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (state.status === "success") {
      setOpen(false);
      window.dispatchEvent(new Event(MONITORING_REFRESH_EVENT));
    }
  }, [state.status]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={isPending || state.status === "success"}
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <LogOut className="h-3.5 w-3.5" aria-hidden />
        {isPending ? "Checking out..." : state.status === "success" ? "Checked out" : "Check out"}
      </button>
      <ActionMessage state={state} />

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px]"
            aria-label="Close dialog"
            onClick={() => setOpen(false)}
          />
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="checkout-title"
            aria-describedby="checkout-desc"
            className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-start gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="checkout-title" className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Confirm check-out
                </h2>
                <p id="checkout-desc" className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {reportPending
                    ? "Your end-of-day report is still not submitted. You can check out now and submit the report later from End of Day Report / My Follow-up."
                    : "Check out for today? This closes your attendance session for this working day."}
                </p>
              </div>
              <button
                type="button"
                ref={cancelRef}
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>

            {reportPending ? (
              <div className="mx-4 mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                Reminder: report is still pending for HR/Admin review.
              </div>
            ) : (
              <div className="mx-4 mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
                Report is submitted. You can safely close today&apos;s session.
              </div>
            )}

            <form ref={formRef} action={formAction} className="flex justify-end gap-2 px-4 py-3">
              <input type="hidden" name="id" value={id} />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden />
                {isPending ? "Checking out..." : "Yes, check out"}
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
