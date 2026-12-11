
"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowLeft, Save } from "lucide-react";
import { saveLeadAction } from "@/app/staff-actions";
import type { Lead, LeadActionState, StaffAssignee } from "@/lib/leads/types";
import {
  getAssigneeName,
  getLeadStatusLabel,
  LEAD_STATUSES,
} from "@/lib/leads/types";

const initialState: LeadActionState = {};

export function LeadForm({
  lead,
  staff,
  staffLoadError,
  backHref,
  lockAssigneeId,
  lockAssigneeLabel,
}: {
  lead?: Lead;
  staff: StaffAssignee[];
  staffLoadError: boolean;
  backHref: string;
  /** When set (staff create), assignment is locked to this counsellor. */
  lockAssigneeId?: string;
  lockAssigneeLabel?: string;
}) {
  const [state, formAction, isPending] = useActionState(
    saveLeadAction,
    initialState,
  );

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link
        href={backHref}
        className="inline-flex items-center gap-2 text-sm font-semibold text-sky-700 hover:text-sky-900"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to leads
      </Link>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm sm:p-8">
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-700">
            Lead management
          </p>

          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {lead ? "Edit lead" : "Create a lead"}
          </h2>

          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            {lockAssigneeId
              ? "New leads you create are assigned to you automatically."
              : "Lead records and assignments are checked against database policies."}
          </p>
        </div>

        {staffLoadError ? (
          <p
            role="alert"
            className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            Staff options could not be loaded. You can save the lead without an
            assignment and assign it later.
          </p>
        ) : null}

        <form action={formAction} className="space-y-5" noValidate>
          <input type="hidden" name="return_to" value={backHref} />

          {lead ? (
            <input type="hidden" name="id" value={lead.id} />
          ) : null}

          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              name="student_name"
              label="Student name"
              required
              defaultValue={lead?.student_name ?? ""}
              error={state.fieldErrors?.student_name}
            />

            <Field
              name="student_email"
              label="Email"
              type="email"
              defaultValue={lead?.student_email ?? ""}
              error={state.fieldErrors?.student_email}
            />

            <Field
              name="student_phone"
              label="Phone"
              type="tel"
              defaultValue={lead?.student_phone ?? ""}
              error={state.fieldErrors?.student_phone}
            />

            <Field
              name="course_interest"
              label="Course interest"
              defaultValue={lead?.course_interest ?? ""}
              error={state.fieldErrors?.course_interest}
            />

            <Field
              name="source"
              label="Lead source"
              defaultValue={lead?.source ?? ""}
              error={state.fieldErrors?.source}
            />

            <label>
              <span className="mb-2 block text-sm font-semibold text-slate-700">
                Status
              </span>

              <select
                name="status"
                defaultValue={lead?.status ?? "new"}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              >
                {LEAD_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {getLeadStatusLabel(status)}
                  </option>
                ))}
              </select>
            </label>

            {lockAssigneeId ? (
              <label className="sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold text-[var(--text-secondary)]">
                  Assigned to
                </span>
                <input type="hidden" name="assigned_to" value={lockAssigneeId} />
                <input
                  className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 text-sm font-medium text-[var(--text-primary)]"
                  value={lockAssigneeLabel || "You"}
                  disabled
                  readOnly
                />
                <span className="mt-1.5 block text-xs text-[var(--text-muted)]">
                  Staff leads stay on your Lead Centre list.
                </span>
              </label>
            ) : (
              <label className="sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold text-slate-700">
                  Assign to staff
                </span>

                <select
                  name="assigned_to"
                  defaultValue={lead?.assigned_to ?? ""}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
                >
                  <option value="">Unassigned</option>

                  {lead?.assigned_to &&
                  !staff.some((person) => person.id === lead.assigned_to) ? (
                    <option value={lead.assigned_to}>
                      Current assignee unavailable - reassign or unassign
                    </option>
                  ) : null}

                  {staff.map((person) => (
                    <option key={person.id} value={person.id}>
                      {getAssigneeName(person)}
                    </option>
                  ))}
                </select>

                <span className="mt-1.5 block text-xs text-slate-500">
                  Only active staff are available for assignment.
                  {lead?.assigned_to &&
                  !staff.some((person) => person.id === lead.assigned_to)
                    ? " This lead's current assignment is no longer available and must be changed before saving."
                    : ""}
                </span>
              </label>
            )}

            <label className="sm:col-span-2">
              <span className="mb-2 block text-sm font-semibold text-slate-700">
                Internal notes
              </span>

              <textarea
                name="notes"
                rows={4}
                maxLength={5000}
                defaultValue={lead?.notes ?? ""}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              />
            </label>
          </div>

          {state.message ? (
            <p
              role={state.status === "success" ? "status" : "alert"}
              className={
                state.status === "success"
                  ? "rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
                  : "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              }
            >
              {state.message}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
            <Link
              href={backHref}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </Link>

            <button
              type="submit"
              disabled={isPending}
              aria-busy={isPending}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-sky-800 px-5 text-sm font-bold text-white hover:bg-sky-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Save aria-hidden="true" className="size-4" />
              {isPending
                ? "Saving..."
                : lead
                  ? "Save lead"
                  : "Create lead"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function Field({
  name,
  label,
  type = "text",
  defaultValue,
  required = false,
  error,
}: {
  name: string;
  label: string;
  type?: string;
  defaultValue: string;
  required?: boolean;
  error?: string;
}) {
  return (
    <label>
      <span className="mb-2 block text-sm font-semibold text-slate-700">
        {label}
        {required ? <span className="text-red-600"> *</span> : null}
      </span>

      <input
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue}
        maxLength={name === "student_email" ? 254 : 160}
        aria-invalid={Boolean(error)}
        className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
      />

      {error ? (
        <span className="mt-1.5 block text-xs text-red-700">{error}</span>
      ) : null}
    </label>
  );
}
