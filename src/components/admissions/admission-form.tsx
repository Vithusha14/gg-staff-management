"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveAdmissionAction } from "@/app/admission-actions";
import type { Admission, AdmissionFormState } from "@/lib/admissions/types";

const initialState: AdmissionFormState = {};
const inputClass =
  "mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100";

export function AdmissionForm({
  admission,
  leads,
  staff,
}: {
  admission?: Admission;
  leads: { id: string; student_name: string; student_email: string | null }[];
  staff: { id: string; first_name: string | null; last_name: string | null }[];
}) {
  const [state, action, pending] = useActionState(saveAdmissionAction, initialState);
  const isEditing = Boolean(admission);

  return (
    <form action={action} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      {admission ? <input type="hidden" name="id" value={admission.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-slate-700">
          Application number
          <input name="application_number" required maxLength={80} defaultValue={admission?.application_number ?? ""} className={inputClass} />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Student name
          <input name="student_name" required maxLength={200} defaultValue={admission?.student_name ?? ""} className={inputClass} />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Student email
          <input name="student_email" type="email" maxLength={254} defaultValue={admission?.student_email ?? ""} className={inputClass} />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Student phone
          <input name="student_phone" maxLength={40} defaultValue={admission?.student_phone ?? ""} className={inputClass} />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Program
          <input name="program" required maxLength={200} defaultValue={admission?.program ?? ""} className={inputClass} />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Admission status
          <select name="status" defaultValue={admission?.status ?? "applied"} className={inputClass}>
            <option value="applied">Applied</option>
            <option value="documents_pending">Documents pending</option>
            <option value="under_review">Under review</option>
            <option value="accepted">Accepted</option>
            <option value="rejected">Rejected</option>
            <option value="enrolled">Enrolled</option>
            <option value="withdrawn">Withdrawn</option>
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Related lead
          <select name="lead_id" defaultValue={admission?.lead_id ?? ""} className={inputClass}>
            <option value="">No linked lead</option>
            {leads.map((lead) => (
              <option key={lead.id} value={lead.id}>
                {lead.student_name}{lead.student_email ? ` · ${lead.student_email}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Managed by active Staff
          <select name="managed_by" defaultValue={admission?.managed_by ?? ""} className={inputClass}>
            <option value="">Unassigned</option>
            {staff.map((person) => (
              <option key={person.id} value={person.id}>
                {[person.first_name, person.last_name].filter(Boolean).join(" ") || "Staff member"}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs leading-5 text-slate-500">
        Existing RLS makes admission records Admin-only. Assigning a manager does not grant that user access until an approved policy change is applied.
      </p>
      {state.message ? (
        <p role={state.status === "success" ? "status" : "alert"} className={state.status === "success" ? "text-sm text-emerald-700" : "text-sm text-red-700"}>
          {state.message}
        </p>
      ) : null}
      <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
        <Link href="/admin/admissions" className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Cancel
        </Link>
        <button type="submit" disabled={pending} className="h-11 rounded-xl bg-sky-800 px-5 text-sm font-bold text-white hover:bg-sky-900 disabled:opacity-60">
          {pending ? "Saving..." : isEditing ? "Save changes" : "Create admission"}
        </button>
      </div>
    </form>
  );
}
