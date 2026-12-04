"use client";

import { useActionState } from "react";
import { updateManagedStaffRoleAction } from "@/app/staff-actions";
import type { StaffFormState, StaffProfile } from "@/lib/staff/types";

const initialState: StaffFormState = {};

export function StaffRoleForm({ profile }: { profile: StaffProfile }) {
  const [state, action, pending] = useActionState(updateManagedStaffRoleAction, initialState);
  return (
    <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-bold text-slate-900">Role assignment</h3>
      <p className="mt-1 text-sm leading-6 text-slate-600">
        Admins can promote Staff to HR Manager or return an HR Manager to Staff. Admin privileges cannot be assigned here.
      </p>
      <form action={action} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <input type="hidden" name="id" value={profile.id} />
        <label className="flex-1 text-sm font-semibold text-slate-700">
          Database role
          <select name="role" defaultValue={profile.role} className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800">
            <option value="staff">Staff</option>
            <option value="hr_manager">HR Manager</option>
          </select>
        </label>
        <button type="submit" disabled={pending} className="h-11 rounded-xl bg-sky-800 px-5 text-sm font-bold text-white hover:bg-sky-900 disabled:opacity-60">
          {pending ? "Saving..." : "Update role"}
        </button>
      </form>
      {state.message ? (
        <p role={state.status === "success" ? "status" : "alert"} className={`mt-3 text-sm ${state.status === "success" ? "text-emerald-700" : "text-red-700"}`}>
          {state.message}
        </p>
      ) : null}
    </section>
  );
}
