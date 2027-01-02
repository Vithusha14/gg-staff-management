"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { announceStaffDeleted } from "@/components/staff/staff-deleted-presence";

export function StaffDeleteButton({
  staffId,
  staffName,
  redirectTo,
  compact = false,
}: {
  staffId: string;
  staffName: string;
  redirectTo?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function confirmDelete() {
    setError(null);
    start(async () => {
      let result: { status?: string; message?: string } = {};
      let ok = false;
      try {
        const response = await fetch("/api/admin/staff/delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ staffId }),
        });
        ok = response.ok;
        result = (await response.json()) as { status?: string; message?: string };
      } catch {
        setError("Could not delete this staff account.");
        return;
      }
      if (!ok || result.status !== "success") {
        setError(result.message ?? "Could not delete this staff account.");
        return;
      }
      setOpen(false);
      if (redirectTo) {
        router.push(redirectTo);
        return;
      }
      announceStaffDeleted(staffId);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setError(null);
          setOpen(true);
        }}
        className={
          compact
            ? "inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 px-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
            : "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-sm font-bold text-rose-700 hover:bg-rose-100"
        }
      >
        <Trash2 className="size-3.5" aria-hidden />
        Delete
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 p-4"
          role="presentation"
          onClick={() => {
            if (!pending) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`staff-delete-${staffId}`}
            className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id={`staff-delete-${staffId}`}
              className="text-lg font-bold text-[var(--text-primary)]"
            >
              Delete this staff account?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              “{staffName}” will lose portal access. Their attendance, leave, and
              personal records are removed. Leads they created stay and move to
              you. This cannot be undone.
            </p>
            {error ? (
              <p role="alert" className="mt-3 text-sm text-rose-600">
                {error}
              </p>
            ) : null}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={pending}
                onClick={() => setOpen(false)}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={confirmDelete}
                className="inline-flex h-10 items-center justify-center rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {pending ? "Deleting…" : "Delete staff"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
