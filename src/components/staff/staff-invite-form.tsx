"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowLeft, Send } from "lucide-react";
import { inviteStaffAction } from "@/app/staff-actions";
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

export function StaffInviteForm({ backHref }: { backHref: string }) {
  const [state, formAction, isPending] = useActionState(
    inviteStaffAction,
    initialState,
  );

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5">
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:text-sky-950"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to staff
        </Link>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-700">
            Secure invitation
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Create a staff account
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            An invitation is sent through Supabase Auth. The database assigns
            the default <span className="font-semibold">staff</span> role.
          </p>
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
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-600 to-sky-800 px-5 text-sm font-bold text-white shadow-sm transition hover:from-sky-700 hover:to-sky-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Send aria-hidden="true" className="size-4" />
              {isPending ? "Sending invitation..." : "Send invitation"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
