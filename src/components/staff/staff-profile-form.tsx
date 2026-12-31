"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowLeft, Save } from "lucide-react";
import { updateStaffProfileAction } from "@/app/staff-actions";
import { HistoryBackButton } from "@/components/navigation/history-back";
import { ProfilePhotoUpload } from "@/components/profile/profile-photo-upload";
import { profilePhotoUrl } from "@/lib/profile/photo";
import { POSITION_CATALOG, getPositionLabel } from "@/lib/positions/catalog";
import type { StaffProfile, StaffFormState } from "@/lib/staff/types";
import { getStaffFullName } from "@/lib/staff/types";

const initialState: StaffFormState = {};

export function StaffProfileForm({
  profile,
  backHref,
}: {
  profile: StaffProfile;
  backHref: string;
}) {
  const [state, formAction, isPending] = useActionState(
    updateStaffProfileAction,
    initialState,
  );
  const fields = [
    { name: "first_name", label: "First name", value: profile.first_name ?? "", required: true },
    { name: "last_name", label: "Last name", value: profile.last_name ?? "", required: true },
    { name: "phone", label: "Phone", value: profile.phone ?? "", required: false },
    { name: "address", label: "Address", value: profile.address ?? "", required: false },
    { name: "job_title", label: "Job title", value: profile.job_title ?? "", required: false },
    { name: "department", label: "Department", value: profile.department ?? "", required: false },
    { name: "hired_on", label: "Joining date", value: profile.hired_on ?? "", required: false },
  ] as const;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <HistoryBackButton
        fallbackHref={backHref}
        className="inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:text-sky-950"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to staff
      </HistoryBackButton>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-700">
            Staff profile
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {getStaffFullName(profile)}
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {profile.role === "hr_manager" ? "HR Manager" : "Staff"}
            {profile.position_code ? ` · ${getPositionLabel(profile.position_code)}` : ""}
          </p>
        </div>

        <div className="mb-6">
          <ProfilePhotoUpload
            name={getStaffFullName(profile)}
            userId={profile.id}
            initialUrl={profilePhotoUrl(profile.avatar_path)}
            large
            avatarStyle={
              profile.avatar_path?.startsWith("style:")
                ? profile.avatar_path.slice("style:".length)
                : undefined
            }
          />
        </div>

        <dl className="mb-6 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
          {[
            ["Department", profile.department],
            ["Position", profile.position_code ? getPositionLabel(profile.position_code) : null],
            ["Work email", profile.work_email],
            ["Phone", profile.phone],
            ["Address", profile.address],
            ["Username", profile.username],
            ["Job title", profile.job_title],
            ["Joined", profile.hired_on],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{value || "-"}</dd>
            </div>
          ))}
        </dl>

        <h3 className="mb-4 text-sm font-bold text-slate-900">Edit details</h3>

        <form action={formAction} className="space-y-5" noValidate>
          <input type="hidden" name="id" value={profile.id} />
          <div className="grid gap-5 sm:grid-cols-2">
            {fields.map((field) => {
              const error = state.fieldErrors?.[
                field.name as keyof NonNullable<StaffFormState["fieldErrors"]>
              ];
              return (
                <div key={field.name}>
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
                    type={field.name === "hired_on" ? "date" : "text"}
                    defaultValue={field.value}
                    required={field.required}
                    aria-invalid={Boolean(error)}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
                  />
                  {error ? (
                    <p className="mt-1.5 text-xs text-red-700">{error}</p>
                  ) : null}
                </div>
              );
            })}
            <label className="sm:col-span-2">
              <span className="mb-2 block text-sm font-semibold text-slate-700">
                Work email
              </span>
              <input
                name="work_email"
                type="email"
                defaultValue={profile.work_email ?? ""}
                maxLength={254}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              />
              <span className="mt-1.5 block text-xs text-slate-500">
                Updating work email does not change their login username.
              </span>
              {state.fieldErrors?.work_email ? (
                <span className="mt-1.5 block text-xs text-red-700">
                  {state.fieldErrors.work_email}
                </span>
              ) : null}
            </label>
            <label>
              <span className="mb-2 block text-sm font-semibold text-slate-700">
                Company position
              </span>
              <select
                name="position_code"
                defaultValue={profile.position_code ?? ""}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              >
                <option value="">Unassigned</option>
                {POSITION_CATALOG.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="mb-2 block text-sm font-semibold text-slate-700">
                Employment status
              </span>
              <select
                name="employment_status"
                defaultValue={profile.employment_status}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              >
                <option value="active">Active</option>
                <option value="on_leave">On leave</option>
                <option value="inactive">Inactive</option>
                <option value="terminated">Terminated</option>
              </select>
            </label>
          </div>
          <p className="text-xs leading-5 text-slate-500">
            Username and Auth credentials are managed separately. Passwords are never displayed.
          </p>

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
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-sky-800 px-5 text-sm font-bold text-white hover:bg-sky-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Save aria-hidden="true" className="size-4" />
              {isPending ? "Saving..." : "Save changes"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
