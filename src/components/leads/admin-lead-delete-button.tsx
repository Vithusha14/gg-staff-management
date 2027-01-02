"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";

export function AdminLeadDeleteButton({
  leadId,
  leadName,
  redirectTo,
  className,
}: {
  leadId: string;
  leadName: string;
  redirectTo?: string;
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function confirmDelete(button: HTMLButtonElement) {
    setError(null);
    start(async () => {
      let result: { status?: string; message?: string } = {};
      let ok = false;
      try {
        const response = await fetch("/api/admin/leads/delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ leadId }),
        });
        ok = response.ok;
        result = (await response.json()) as { status?: string; message?: string };
      } catch {
        setError("Could not delete this lead.");
        return;
      }
      if (!ok || result.status !== "success") {
        setError(result.message ?? "Could not delete this lead.");
        return;
      }
      setOpen(false);
      if (redirectTo) {
        router.push(redirectTo);
        return;
      }
      button.closest("tr")?.remove();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className={
          className ??
          "inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100"
        }
      >
        <Trash2 className="size-3.5" aria-hidden />
        Delete lead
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
            aria-labelledby="admin-lead-delete-title"
            className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="admin-lead-delete-title"
              className="text-lg font-bold text-[var(--text-primary)]"
            >
              Delete this lead?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              “{leadName}” and this lead’s follow-ups, documents, and related
              records will be removed. This cannot be undone.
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
                onClick={(event) => confirmDelete(event.currentTarget)}
                className="inline-flex h-10 items-center justify-center rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {pending ? "Deleting…" : "Delete lead"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
