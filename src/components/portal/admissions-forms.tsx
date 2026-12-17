"use client";

import { useActionState } from "react";
import {
  createApplicationAction,
  createPaymentAction,
  deleteSopDraftAction,
  saveInterviewPrepAction,
  saveSopDraftAction,
  updateApplicationAction,
  updatePaymentStatusAction,
  type AdmissionsActionState,
} from "@/app/admissions-portal-actions";
import {
  APPLICATION_STATUSES,
  INTERVIEW_CHECKLIST,
  INTERVIEW_OUTCOMES,
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
  SOP_SECTIONS,
  SOP_STATUSES,
  humanizeStatus,
} from "@/lib/admissions/application-status";

const initial: AdmissionsActionState = {};
const input =
  "h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm outline-none focus:border-sky-500";
const area = `${input} h-auto py-2`;
const btn =
  "inline-flex h-10 items-center rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60";
const btnGhost =
  "inline-flex h-9 items-center rounded-xl border border-[var(--border)] px-3 text-xs font-bold hover:border-sky-400 disabled:opacity-60";
const card = "space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4";
const label = "block space-y-1 text-xs font-semibold text-[var(--text-muted)]";

function Msg({ state }: { state: AdmissionsActionState }) {
  if (!state.message) return null;
  return (
    <p
      role={state.status === "error" ? "alert" : "status"}
      className={`text-sm font-medium ${state.status === "error" ? "text-rose-700" : "text-emerald-700"}`}
    >
      {state.message}
    </p>
  );
}

function Options({ values }: { values: readonly string[] }) {
  return (
    <>
      {values.map((v) => (
        <option key={v} value={v}>
          {humanizeStatus(v).replace(/^\w/, (c) => c.toUpperCase())}
        </option>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
export function ApplicationCreateForm() {
  const [state, action, pending] = useActionState(createApplicationAction, initial);
  return (
    <form action={action} className={card}>
      <h3 className="text-sm font-bold">New application</h3>
      <input name="student_name" required placeholder="Student name" className={input} />
      <input name="university_name" placeholder="University" className={input} />
      <input name="course_name" placeholder="Course" className={input} />
      <div className="grid gap-3 sm:grid-cols-3">
        <input name="intake" placeholder="Intake e.g. Sep 2027" className={input} />
        <label className={label}>
          Submission date
          <input type="date" name="submission_date" className={input} />
        </label>
        <label className={label}>
          Status
          <select name="application_status" defaultValue="draft" className={input}>
            <Options values={APPLICATION_STATUSES} />
          </select>
        </label>
      </div>
      <textarea name="notes" rows={2} placeholder="Notes" className={area} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Create application"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function ApplicationUpdateForm({
  id,
  status,
  offerType,
  notes,
}: {
  id: string;
  status: string;
  offerType: string | null;
  notes: string | null;
}) {
  const [state, action, pending] = useActionState(updateApplicationAction, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr]">
        <select name="application_status" defaultValue={status} className={input} aria-label="Application status">
          <Options values={APPLICATION_STATUSES} />
        </select>
        <input name="offer_type" defaultValue={offerType ?? ""} placeholder="Offer type / conditions" className={input} />
      </div>
      <textarea name="notes" rows={2} defaultValue={notes ?? ""} placeholder="Notes" className={area} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={btnGhost}>
          {pending ? "Saving…" : "Update"}
        </button>
        <Msg state={state} />
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
export function PaymentForm({ applications }: { applications: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState(createPaymentAction, initial);
  return (
    <form action={action} className={card}>
      <h3 className="text-sm font-bold">Record payment</h3>
      <input name="student_name" required placeholder="Student name" className={input} />
      <select name="application_id" defaultValue="" className={input} aria-label="Application">
        <option value="">Not linked to an application</option>
        {applications.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </select>
      <div className="grid gap-3 sm:grid-cols-2">
        <select name="payment_type" defaultValue="application_fee" className={input} aria-label="Payment type">
          <Options values={PAYMENT_TYPES} />
        </select>
        <select name="status" defaultValue="pending" className={input} aria-label="Payment status">
          <Options values={PAYMENT_STATUSES} />
        </select>
        <input type="number" name="amount" min={0} step="0.01" required placeholder="Amount" className={input} />
        <input name="currency" defaultValue="LKR" className={input} aria-label="Currency" />
        <label className={label}>
          Due date
          <input type="date" name="due_date" className={input} />
        </label>
        <label className={label}>
          Reference
          <input name="reference" placeholder="Receipt / transfer ref" className={input} />
        </label>
      </div>
      <textarea name="notes" rows={2} placeholder="Notes" className={area} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Save payment"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function PaymentStatusForm({ id, status }: { id: string; status: string }) {
  const [state, action, pending] = useActionState(updatePaymentStatusAction, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <select name="status" defaultValue={status} className={`${input} max-w-36`} aria-label="Payment status">
        <Options values={PAYMENT_STATUSES} />
      </select>
      <button type="submit" disabled={pending} className={btnGhost}>
        Update
      </button>
      <Msg state={state} />
    </form>
  );
}

// ---------------------------------------------------------------------------
export type SopDraftRow = {
  id: string;
  student_name: string;
  target_university: string | null;
  course_name: string | null;
  status: string;
  reviewer_notes: string | null;
  sections: Record<string, string>;
};

export function SopForm({ draft, canDelete }: { draft?: SopDraftRow; canDelete?: boolean }) {
  const [state, action, pending] = useActionState(saveSopDraftAction, initial);
  const [delState, delAction, delPending] = useActionState(deleteSopDraftAction, initial);
  return (
    <div className={card}>
      <form action={action} className="space-y-3">
        <h3 className="text-sm font-bold">{draft ? `Edit SOP — ${draft.student_name}` : "New SOP draft"}</h3>
        {draft ? <input type="hidden" name="id" value={draft.id} /> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <input name="student_name" required defaultValue={draft?.student_name} placeholder="Student name" className={input} />
          <select name="status" defaultValue={draft?.status ?? "draft"} className={input} aria-label="SOP status">
            <Options values={SOP_STATUSES} />
          </select>
          <input name="target_university" defaultValue={draft?.target_university ?? ""} placeholder="Target university" className={input} />
          <input name="course_name" defaultValue={draft?.course_name ?? ""} placeholder="Course" className={input} />
        </div>
        {SOP_SECTIONS.map((section) => (
          <label key={section.key} className={label}>
            {section.label}
            <textarea
              name={section.key}
              rows={3}
              defaultValue={draft?.sections?.[section.key] ?? ""}
              placeholder={section.hint}
              className={area}
            />
          </label>
        ))}
        <textarea name="reviewer_notes" rows={2} defaultValue={draft?.reviewer_notes ?? ""} placeholder="Reviewer notes" className={area} />
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} className={btn}>
            {pending ? "Saving…" : draft ? "Save changes" : "Save draft"}
          </button>
          <Msg state={state} />
        </div>
      </form>
      {draft && canDelete ? (
        <form action={delAction} className="flex items-center gap-3">
          <input type="hidden" name="id" value={draft.id} />
          <button type="submit" disabled={delPending} className="text-xs font-bold text-rose-700 hover:underline">
            Delete draft
          </button>
          <Msg state={delState} />
        </form>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
export type InterviewPrepRow = {
  id: string;
  student_name: string;
  university_name: string | null;
  platform: string | null;
  interview_at: string | null; // datetime-local value
  outcome: string;
  notes: string | null;
  mock_done: boolean;
  checklist: Record<string, boolean>;
};

export function InterviewPrepForm({ prep }: { prep?: InterviewPrepRow }) {
  const [state, action, pending] = useActionState(saveInterviewPrepAction, initial);
  return (
    <form action={action} className={card}>
      <h3 className="text-sm font-bold">{prep ? `Interview — ${prep.student_name}` : "New interview preparation"}</h3>
      {prep ? <input type="hidden" name="id" value={prep.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <input name="student_name" required defaultValue={prep?.student_name} placeholder="Student name" className={input} />
        <input name="university_name" defaultValue={prep?.university_name ?? ""} placeholder="University" className={input} />
        <label className={label}>
          Interview date & time
          <input type="datetime-local" name="interview_at" defaultValue={prep?.interview_at ?? ""} className={input} />
        </label>
        <label className={label}>
          Platform
          <input name="platform" defaultValue={prep?.platform ?? ""} placeholder="Teams / Zoom / phone" className={input} />
        </label>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Checklist</legend>
        {INTERVIEW_CHECKLIST.map((item) => (
          <label key={item.key} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name={`check_${item.key}`}
              defaultChecked={prep?.checklist?.[item.key] ?? false}
              className="mt-1"
            />
            {item.label}
          </label>
        ))}
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" name="mock_done" defaultChecked={prep?.mock_done ?? false} />
          Mock interview completed
        </label>
      </fieldset>
      <label className={label}>
        Outcome
        <select name="outcome" defaultValue={prep?.outcome ?? "pending"} className={input}>
          <Options values={INTERVIEW_OUTCOMES} />
        </select>
      </label>
      <textarea name="notes" rows={3} defaultValue={prep?.notes ?? ""} placeholder="Notes / feedback" className={area} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={btn}>
          {pending ? "Saving…" : prep ? "Save changes" : "Save preparation"}
        </button>
        <Msg state={state} />
      </div>
    </form>
  );
}
