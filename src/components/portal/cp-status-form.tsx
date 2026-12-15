"use client";

import { useActionState } from "react";
import { createCpStatusAction, type BdActionState } from "@/app/bd-portal-actions";

const initial: BdActionState = {};

export function CreateCpStatusForm({
  partners,
}: {
  partners: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(createCpStatusAction, initial);
  return (
    <form
      action={action}
      className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4"
    >
      <h3 className="text-sm font-bold">Add CP status</h3>
      <input
        name="student_name"
        required
        placeholder="Student name"
        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm outline-none focus:border-sky-500"
      />
      <select
        name="partner_id"
        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm outline-none focus:border-sky-500"
        defaultValue=""
      >
        <option value="">No partner</option>
        {partners.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <input
        name="cp_status"
        required
        placeholder="CP status"
        defaultValue="open"
        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm outline-none focus:border-sky-500"
      />
      <textarea
        name="remarks"
        rows={2}
        placeholder="Remarks"
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2 text-sm outline-none focus:border-sky-500"
      />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-10 items-center rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save"}
      </button>
      {state.message ? (
        <p
          className={`text-sm font-medium ${
            state.status === "error" ? "text-rose-700" : "text-emerald-700"
          }`}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
