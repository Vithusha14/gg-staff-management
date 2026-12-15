"use client";

import { useActionState, useState } from "react";
import { ArrowLeft, Copy, Send, UserPlus } from "lucide-react";
import {
  createStaffAccountAction,
  inviteHrManagerAction,
} from "@/app/staff-actions";
import { HistoryBackButton } from "@/components/navigation/history-back";
import { POSITION_CATALOG } from "@/lib/positions/catalog";
import type { StaffFormState } from "@/lib/staff/types";

const initialState: StaffFormState = {};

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
  const [copied, setCopied] = useState(false);

  async function copyCredentials() {
    if (!state.temporaryPassword) return;
    const text = state.createdUsername
      ? `Username: ${state.createdUsername}\nTemporary password: ${state.temporaryPassword}`
      : state.temporaryPassword;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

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
              ? "Create a username and temporary password. No work email is required for first login. The staff member must change the password before opening their position portal."
              : "Only an Admin can invite an HR Manager. Supabase sends the existing invitation email and the Admin assigns the HR Manager role."}
          </p>
        </div>

        <form action={formAction} className="space-y-5" noValidate>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="first_name" className="mb-2 block text-sm font-semibold text-slate-700">
                First name <span className="text-red-600">*</span>
              </label>
              <input
                id="first_name"
                name="first_name"
                required
                maxLength={80}
                aria-invalid={Boolean(state.fieldErrors?.first_name)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              />
              {state.fieldErrors?.first_name ? (
                <p className="mt-1.5 text-xs text-red-700">{state.fieldErrors.first_name}</p>
              ) : null}
            </div>
            <div>
              <label htmlFor="last_name" className="mb-2 block text-sm font-semibold text-slate-700">
                Last name <span className="text-red-600">*</span>
              </label>
              <input
                id="last_name"
                name="last_name"
                required
                maxLength={80}
                aria-invalid={Boolean(state.fieldErrors?.last_name)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              />
              {state.fieldErrors?.last_name ? (
                <p className="mt-1.5 text-xs text-red-700">{state.fieldErrors.last_name}</p>
              ) : null}
            </div>

            {isStaff ? (
              <>
                <div>
                  <label htmlFor="username" className="mb-2 block text-sm font-semibold text-slate-700">
                    Username <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="username"
                    name="username"
                    required
                    autoComplete="off"
                    maxLength={32}
                    placeholder="e.g. nimal.perera"
                    aria-invalid={Boolean(state.fieldErrors?.username)}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
                  />
                  <p className="mt-1.5 text-xs text-slate-500">
                    Unique, case-insensitive. Letters, numbers, . _ -
                  </p>
                  {state.fieldErrors?.username ? (
                    <p className="mt-1.5 text-xs text-red-700">{state.fieldErrors.username}</p>
                  ) : null}
                </div>
                <div>
                  <label
                    htmlFor="temporary_password"
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    Temporary password <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="temporary_password"
                    name="temporary_password"
                    type="text"
                    required
                    minLength={12}
                    maxLength={72}
                    autoComplete="new-password"
                    placeholder="Min 12 chars, upper, lower, number"
                    aria-invalid={Boolean(state.fieldErrors?.temporary_password)}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
                  />
                  {state.fieldErrors?.temporary_password ? (
                    <p className="mt-1.5 text-xs text-red-700">
                      {state.fieldErrors.temporary_password}
                    </p>
                  ) : null}
                </div>
              </>
            ) : null}

            <div className={isStaff ? "" : "sm:col-span-2"}>
              <label htmlFor="work_email" className="mb-2 block text-sm font-semibold text-slate-700">
                Work email{isStaff ? " (optional)" : <span className="text-red-600"> *</span>}
              </label>
              <input
                id="work_email"
                name="work_email"
                type="email"
                required={!isStaff}
                maxLength={254}
                aria-invalid={Boolean(state.fieldErrors?.work_email)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              />
              {isStaff ? (
                <p className="mt-1.5 text-xs text-slate-500">
                  Can be added later without changing their login username.
                </p>
              ) : null}
              {state.fieldErrors?.work_email ? (
                <p className="mt-1.5 text-xs text-red-700">{state.fieldErrors.work_email}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="phone" className="mb-2 block text-sm font-semibold text-slate-700">
                Phone number
              </label>
              <input
                id="phone"
                name="phone"
                type="tel"
                maxLength={40}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              />
            </div>
            <div>
              <label htmlFor="job_title" className="mb-2 block text-sm font-semibold text-slate-700">
                Job title
              </label>
              <input
                id="job_title"
                name="job_title"
                maxLength={100}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              />
            </div>
            <div>
              <label htmlFor="department" className="mb-2 block text-sm font-semibold text-slate-700">
                Department
              </label>
              <input
                id="department"
                name="department"
                maxLength={100}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              />
            </div>
            <div>
              <label htmlFor="hired_on" className="mb-2 block text-sm font-semibold text-slate-700">
                Joining date
              </label>
              <input
                id="hired_on"
                name="hired_on"
                type="date"
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              />
            </div>

            {isStaff ? (
              <div>
                <label
                  htmlFor="employment_status"
                  className="mb-2 block text-sm font-semibold text-slate-700"
                >
                  Employment status
                </label>
                <select
                  id="employment_status"
                  name="employment_status"
                  defaultValue="active"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
                >
                  <option value="active">Active</option>
                  <option value="on_leave">On leave</option>
                  <option value="inactive">Inactive</option>
                  <option value="terminated">Terminated</option>
                </select>
              </div>
            ) : null}

            <div className="sm:col-span-2">
              <label
                htmlFor="position_code"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Company position
              </label>
              <select
                id="position_code"
                name="position_code"
                defaultValue=""
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              >
                <option value="">Unassigned</option>
                {POSITION_CATALOG.filter((p) => p.code !== "founder_ceo").map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} · {p.department}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-slate-500">
                Controls which position portal opens after login (e.g. COO → /portal/coo).
              </p>
              {state.fieldErrors?.position_code ? (
                <p className="mt-1.5 text-xs text-red-700">{state.fieldErrors.position_code}</p>
              ) : null}
            </div>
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
            <section
              className="rounded-xl border border-amber-300 bg-amber-50 p-4"
              aria-labelledby="temporary-password-title"
            >
              <h3 id="temporary-password-title" className="text-sm font-bold text-amber-950">
                Share these credentials once
              </h3>
              <p className="mt-1 text-sm text-amber-900">
                Existing passwords are never shown. This temporary password appears only now.
              </p>
              {state.createdUsername ? (
                <p className="mt-3 text-sm text-amber-950">
                  Username:{" "}
                  <code className="rounded bg-white px-2 py-0.5 font-mono text-slate-900">
                    {state.createdUsername}
                  </code>
                </p>
              ) : null}
              <code className="mt-3 block select-all break-all rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-sm text-slate-900">
                {state.temporaryPassword}
              </code>
              <button
                type="button"
                onClick={copyCredentials}
                className="mt-3 inline-flex h-10 items-center gap-2 rounded-xl border border-amber-300 bg-white px-3 text-sm font-semibold text-amber-950 hover:bg-amber-100"
              >
                <Copy className="size-4" aria-hidden />
                {copied ? "Copied" : "Copy username + password"}
              </button>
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
                ? isStaff
                  ? "Creating account..."
                  : "Sending invitation..."
                : isStaff
                  ? "Create Staff account"
                  : "Send HR Manager invitation"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
