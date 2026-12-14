"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowLeft, Send, UserPlus } from "lucide-react";
import {
  createStaffAccountAction,
  inviteHrManagerAction,
} from "@/app/staff-actions";
import { HistoryBackButton } from "@/components/navigation/history-back";
import type { StaffFormState } from "@/lib/staff/types";

const initialState: StaffFormState = {};

const fields = [
  { name: "first_name", label: "First name", type: "text", required: true },
  { name: "last_name", label: "Last name", type: "text", required: true },
  { name: "work_email", label: "Work email", type: "email", required: true },
  { name: "phone", label: "Phone", type: "tel", required: false },
  { name: "job_title", label: "Job title", type: "text", required: false },
  { name: "department", label: "Department", type: "text", required: false },
  { name: "hired_on", label: "Joining date", type: "date", required: false },
] as const;

export function EmployeeAccountForm({
  backHref,
  accountRole = "staff",
}: {
  backHref: string;
  accountRole?: "staff" | "hr_manager";
}) {
  const isStaff = accountRole === "staff";
  const [state, formAction, isPending] = useActionState(
    isStaff ? createStaffAccountAction : inviteHrManagerAction,
    initialState,
  );

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5">
        <HistoryBackButton
          fallbackHref={backHref}
          className="inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:text-sky-950"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {isStaff ? "Back to staff" : "Back to HR overview"}
        </HistoryBackButton>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-700">
            {isStaff ? "Direct account creation" : "Admin invitation"}
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {isStaff ? "Create a staff account" : "Invite an HR Manager"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {isStaff
              ? "The account is created securely without sending an invitation email. A temporary password will be shown once and must be changed at first sign-in."
              : "Only an Admin can invite an HR Manager. Supabase sends the existing invitation email and the Admin assigns the HR Manager role."}
          </p>
          {isStaff ? (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
              New accounts are active by default. Employee ID is not stored in the current database schema; an additive proposal is pending approval.
            </p>
          ) : null}
        </div>

        <form action={formAction} className="space-y-5" noValidate>
          <div className="grid gap-5 sm:grid-cols-2">
            {fields.map((field) => {
              const error = state.fieldErrors?.[
                field.name as keyof NonNullable<StaffFormState["fieldErrors"]>
              ];

              return (
                <div
                  key={field.name}
                  className={field.name === "work_email" ? "sm:col-span-2" : ""}
                >
                  <label
                    htmlFor={field.name}
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    {field.label}
                    {field.required ? <span className="text-red-600"> *</span> : null}
                  </label>
                  <input
                    id={field.name}
                    name={field.name}
                    type={field.type}
                    required={field.required}
                    maxLength={field.type === "email" ? 254 : 100}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? `${field.name}-error` : undefined}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
                  />
                  {error ? (
                    <p id={`${field.name}-error`} className="mt-1.5 text-xs text-red-700">
                      {error}
                    </p>
                  ) : null}
                </div>
              );
            })}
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
          {state.temporaryPassword ? (
            <section className="rounded-xl border border-amber-300 bg-amber-50 p-4" aria-labelledby="temporary-password-title">
              <h3 id="temporary-password-title" className="text-sm font-bold text-amber-950">One-time temporary password</h3>
              <p className="mt-1 text-sm text-amber-900">Share this directly with the employee using a secure channel. It will not be emailed or shown again after leaving this page.</p>
              <code className="mt-3 block select-all break-all rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-sm text-slate-900">{state.temporaryPassword}</code>
            </section>
          ) : null}

          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
            <HistoryBackButton
              fallbackHref={backHref}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </HistoryBackButton>
            <button
              type="submit"
              disabled={isPending}
              aria-busy={isPending}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-600 to-sky-800 px-5 text-sm font-bold text-white shadow-sm transition hover:from-sky-700 hover:to-sky-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isStaff ? (
                <UserPlus aria-hidden="true" className="size-4" />
              ) : (
                <Send aria-hidden="true" className="size-4" />
              )}
              {isPending
                ? (isStaff ? "Creating account..." : "Sending invitation...")
                : (isStaff ? "Create Staff account" : "Send HR Manager invitation")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
