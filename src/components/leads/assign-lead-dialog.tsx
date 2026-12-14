"use client";

import { useEffect, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { getAssigneeName, type StaffAssignee } from "@/lib/leads/types";

type Props = {
  open: boolean;
  leadName: string;
  staff: StaffAssignee[];
  pending?: boolean;
  title?: string;
  confirmLabel?: string;
  onConfirm: (staffId: string) => void;
  onCancel: () => void;
};

export function AssignLeadDialog({
  open,
  leadName,
  staff,
  pending = false,
  title = "Assign lead",
  confirmLabel = "Confirm",
  onConfirm,
  onCancel,
}: Props) {
  const [staffId, setStaffId] = useState("");

  useEffect(() => {
    if (open) setStaffId("");
  }, [open, leadName]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-lead-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p
              id="assign-lead-title"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]"
            >
              <UserPlus className="size-4 text-sky-600" aria-hidden />
              {title}
            </p>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Choose a staff member for <span className="font-semibold text-[var(--text-primary)]">{leadName}</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>

        <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]" htmlFor="assign-staff-select">
          Staff member
        </label>
        <select
          id="assign-staff-select"
          value={staffId}
          onChange={(e) => setStaffId(e.target.value)}
          disabled={pending || !staff.length}
          className="mt-1.5 h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)]"
        >
          <option value="">Select staff…</option>
          {staff.map((person) => (
            <option key={person.id} value={person.id}>
              {getAssigneeName(person)}
            </option>
          ))}
        </select>
        {!staff.length ? (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
            No active staff members available to assign.
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="inline-flex h-9 items-center rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || !staffId}
            onClick={() => onConfirm(staffId)}
            className="inline-flex h-9 items-center rounded-xl bg-sky-600 px-3 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-60"
          >
            {pending ? "Assigning…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
