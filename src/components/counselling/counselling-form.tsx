"use client";

import { useActionState, useRef } from "react";
import { saveCounsellingRecordAction } from "@/app/counselling-actions";
import type { CounsellingFormState, CounsellingRecord } from "@/lib/counselling/types";

const initialState: CounsellingFormState = {};
const inputClass = "mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100";

function localDateTime(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function CounsellingForm({
  record,
  leads,
  admissions,
  staff,
}: {
  record?: CounsellingRecord;
  leads: { id: string; student_name: string }[];
  admissions: { id: string; application_number: string; student_name: string }[];
  staff: { id: string; first_name: string | null; last_name: string | null }[];
}) {
  const [state, action, pending] = useActionState(saveCounsellingRecordAction, initialState);
  const timezoneOffset = useRef<HTMLInputElement>(null);
  const isEditing = Boolean(record);
  return (
    <form action={action} onSubmit={() => {
      if (timezoneOffset.current) {
        timezoneOffset.current.value = String(new Date().getTimezoneOffset());
      }
    }} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      {record ? <input type="hidden" name="id" value={record.id} /> : null}
      <input ref={timezoneOffset} type="hidden" name="timezone_offset" defaultValue="0" />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-slate-700">Related lead
          <select name="lead_id" defaultValue={record?.lead_id ?? ""} className={inputClass}>
            <option value="">Not a lead</option>
            {leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.student_name}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-700">Related admission
          <select name="admission_id" defaultValue={record?.admission_id ?? ""} className={inputClass}>
            <option value="">Not an admission</option>
            {admissions.map((admission) => <option key={admission.id} value={admission.id}>{admission.application_number} · {admission.student_name}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-700">Counsellor
          <select name="counsellor_id" defaultValue={record?.counsellor_id ?? ""} className={inputClass}>
            <option value="">Unassigned</option>
            {staff.map((person) => <option key={person.id} value={person.id}>{[person.first_name, person.last_name].filter(Boolean).join(" ") || "Staff member"}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-700">Session date and time
          <input name="session_at" type="datetime-local" required defaultValue={localDateTime(record?.session_at)} className={inputClass} />
        </label>
        <label className="text-sm font-semibold text-slate-700">Duration in minutes
          <input name="duration_minutes" type="number" min={1} max={1440} defaultValue={record?.duration_minutes ?? ""} className={inputClass} />
        </label>
        <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Session summary
          <textarea name="summary" required maxLength={10000} defaultValue={record?.summary ?? ""} rows={4} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100" />
        </label>
        <label className="text-sm font-semibold text-slate-700">Outcome
          <textarea name="outcome" maxLength={5000} defaultValue={record?.outcome ?? ""} rows={3} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100" />
        </label>
        <label className="text-sm font-semibold text-slate-700">Private notes
          <textarea name="private_notes" maxLength={10000} defaultValue={record?.private_notes ?? ""} rows={3} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100" />
        </label>
      </div>
      <p className="text-xs text-slate-500">The database requires exactly one related lead or admission. No follow-up date or completion status is available in this schema.</p>
      {state.message ? <p role={state.status === "success" ? "status" : "alert"} className={state.status === "success" ? "text-sm text-emerald-700" : "text-sm text-red-700"}>{state.message}</p> : null}
      <div className="flex justify-end border-t border-slate-100 pt-4">
        <button type="submit" disabled={pending} className="h-11 rounded-xl bg-sky-800 px-5 text-sm font-bold text-white hover:bg-sky-900 disabled:opacity-60">
          {pending ? "Saving..." : isEditing ? "Save session" : "Create session"}
        </button>
      </div>
    </form>
  );
}
