"use client";

import { useActionState } from "react";
import Link from "next/link";
import { importLeadsAction } from "@/app/staff-actions";
import type { LeadActionState } from "@/lib/leads/types";

const initialState: LeadActionState = {};

export function LeadImportForm() {
  const [state, action, pending] = useActionState(importLeadsAction, initialState);
  return (
    <form action={action} encType="multipart/form-data" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <label className="block text-xs font-semibold text-slate-600">
        Import CSV (up to 1,000 leads, 5 MB)
        <input
          type="file"
          name="file"
          accept=".csv,text/csv"
          required
          className="mt-2 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-sky-50 file:px-3 file:py-2 file:font-semibold file:text-sky-800 hover:file:bg-sky-100"
        />
      </label>
      <p className="mt-2 text-xs text-slate-500">
        Headers: student_name, student_email, student_phone, course_interest, source, status, notes. All imported leads start unassigned.
      </p>
      <Link href="/api/leads/template.csv" prefetch={false} className="mt-2 inline-flex text-xs font-semibold text-sky-800 hover:underline">
        Download CSV template
      </Link>
      {state.message ? <p role={state.status === "success" ? "status" : "alert"} className={`mt-3 text-sm ${state.status === "success" ? "text-emerald-700" : "text-red-700"}`}>{state.message}</p> : null}
      <button type="submit" disabled={pending} className="mt-3 rounded-lg bg-sky-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">
        {pending ? "Importing..." : "Import leads"}
      </button>
    </form>
  );
}
