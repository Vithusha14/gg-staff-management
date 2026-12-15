"use client";

import { useActionState } from "react";
import {
  createBdExpenseAction,
  createBdPartnerAction,
  createPartnerCommAction,
  createVisaCaseAction,
  updateVisaStageAction,
  upsertBdDailyLogAction,
  type BdActionState,
} from "@/app/bd-portal-actions";

const initial: BdActionState = {};

function FormMessage({ state }: { state: BdActionState }) {
  if (!state.message) return null;
  return (
    <p
      className={`text-sm font-medium ${
        state.status === "error" ? "text-rose-700" : "text-emerald-700 dark:text-emerald-300"
      }`}
    >
      {state.message}
    </p>
  );
}

const inputClass =
  "h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm outline-none focus:border-sky-500";
const btnClass =
  "inline-flex h-10 items-center rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60";

export function CreatePartnerForm() {
  const [state, action, pending] = useActionState(createBdPartnerAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Add partner / agent</h3>
      <input name="name" required placeholder="Partner name" className={inputClass} />
      <select name="partner_type" className={inputClass} defaultValue="agent">
        <option value="agent">Agent</option>
        <option value="university">University</option>
        <option value="sub_agent">Sub-agent</option>
        <option value="other">Other</option>
      </select>
      <div className="grid gap-3 sm:grid-cols-2">
        <input name="country" placeholder="Country" className={inputClass} />
        <input name="city" placeholder="City" className={inputClass} />
        <input name="contact_name" placeholder="Contact name" className={inputClass} />
        <input name="contact_phone" placeholder="Phone" className={inputClass} />
      </div>
      <input name="contact_email" type="email" placeholder="Email" className={inputClass} />
      <textarea name="notes" rows={2} placeholder="Notes" className={`${inputClass} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "Saving…" : "Save partner"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function CreateVisaCaseForm() {
  const [state, action, pending] = useActionState(createVisaCaseAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">New visa case</h3>
      <input name="student_name" required placeholder="Student name" className={inputClass} />
      <input name="country" placeholder="Country" className={inputClass} />
      <select name="cas_visa_stage" className={inputClass} defaultValue="cas_pending">
        <option value="cas_pending">CAS pending</option>
        <option value="cas_issued">CAS issued</option>
        <option value="visa_applied">Visa applied</option>
        <option value="visa_granted">Visa granted</option>
        <option value="visa_refused">Visa refused</option>
        <option value="withdrawn">Withdrawn</option>
        <option value="enrolled">Enrolled</option>
      </select>
      <textarea name="remarks" rows={2} placeholder="Remarks" className={`${inputClass} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "Saving…" : "Create case"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function UpdateVisaStageForm({
  id,
  stage,
}: {
  id: string;
  stage: string;
}) {
  const [state, action, pending] = useActionState(updateVisaStageAction, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <select name="cas_visa_stage" defaultValue={stage} className={inputClass}>
        <option value="cas_pending">CAS pending</option>
        <option value="cas_issued">CAS issued</option>
        <option value="visa_applied">Visa applied</option>
        <option value="visa_granted">Visa granted</option>
        <option value="visa_refused">Visa refused</option>
        <option value="withdrawn">Withdrawn</option>
        <option value="enrolled">Enrolled</option>
      </select>
      <button type="submit" disabled={pending} className={btnClass}>
        Update
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function BdDailyLogForm() {
  const [state, action, pending] = useActionState(upsertBdDailyLogAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Today&apos;s BD log</h3>
      <textarea
        name="activity_summary"
        required
        rows={3}
        placeholder="Activity summary"
        className={`${inputClass} h-auto py-2`}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-semibold">
          Partners contacted
          <input name="partners_contacted" type="number" min={0} defaultValue={0} className={`${inputClass} mt-1`} />
        </label>
        <label className="text-xs font-semibold">
          Leads generated
          <input name="leads_generated" type="number" min={0} defaultValue={0} className={`${inputClass} mt-1`} />
        </label>
        <label className="text-xs font-semibold">
          Field visits
          <input name="field_visits" type="number" min={0} defaultValue={0} className={`${inputClass} mt-1`} />
        </label>
      </div>
      <textarea name="notes" rows={2} placeholder="Notes" className={`${inputClass} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "Saving…" : "Save log"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function BdExpenseForm() {
  const [state, action, pending] = useActionState(createBdExpenseAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Log BD expense</h3>
      <input name="category" required placeholder="Category" className={inputClass} />
      <input name="amount" type="number" step="0.01" min={0} required placeholder="Amount" className={inputClass} />
      <textarea name="description" rows={2} placeholder="Description" className={`${inputClass} h-auto py-2`} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="commission_related" className="size-4 accent-sky-600" />
        Commission related
      </label>
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "Saving…" : "Save expense"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function PartnerCommForm({ partners }: { partners: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(createPartnerCommAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Log partner communication</h3>
      <select name="partner_id" required className={inputClass} defaultValue="">
        <option value="" disabled>
          Select partner
        </option>
        {partners.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <input name="topic" required placeholder="Topic" className={inputClass} />
      <input name="outcome" placeholder="Outcome" className={inputClass} />
      <input name="action_item" placeholder="Action item" className={inputClass} />
      <button type="submit" disabled={pending || partners.length === 0} className={btnClass}>
        {pending ? "Saving…" : "Log communication"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}
