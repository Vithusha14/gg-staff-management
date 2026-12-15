"use client";

import { useActionState } from "react";
import {
  createApplicationPortalAction,
  createCeoApprovalAction,
  createCommissionEntryAction,
  createCourseAction,
  createRevenueEntryAction,
  createStudentApplicationAction,
  createUniversityAction,
  reviewCeoApprovalAction,
  updateStudentApplicationStatusAction,
  updateUniversityAction,
  type Phase5ActionState,
} from "@/app/phase5-admin-actions";

const initial: Phase5ActionState = {};

function FormMessage({ state }: { state: Phase5ActionState }) {
  if (!state.message) return null;
  return (
    <p
      className={`text-sm font-medium ${
        state.status === "error" ? "text-rose-700" : "text-emerald-700"
      }`}
    >
      {state.message}
    </p>
  );
}

const inputClass =
  "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-sky-500";
const btnClass =
  "inline-flex h-10 items-center rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60";

type Option = { id: string; label: string };

const APP_STATUSES = [
  "draft",
  "application_sent",
  "pending_docs",
  "conditional_offer",
  "unconditional_offer",
  "deposit_paid",
  "cas_issued",
  "visa_applied",
  "visa_granted",
  "visa_refused",
  "enrolled",
  "rejected",
  "not_meeting_entry",
  "not_eligible_ielts_waiver",
  "programme_closed",
  "withdrawn",
  "deferred",
] as const;

export function CreateUniversityForm() {
  const [state, action, pending] = useActionState(createUniversityAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-bold text-slate-900">Add university</h3>
      <input name="name" required placeholder="University name" className={inputClass} />
      <div className="grid gap-3 sm:grid-cols-2">
        <input name="short_code" placeholder="Short code" className={inputClass} />
        <input name="country" placeholder="Country" className={inputClass} />
        <input name="city" placeholder="City" className={inputClass} />
        <input name="institution_type" placeholder="Institution type" className={inputClass} />
        <input name="ranking" placeholder="Ranking" className={inputClass} />
        <input name="website" placeholder="Website" className={inputClass} />
      </div>
      <input name="campuses" placeholder="Campuses" className={inputClass} />
      <input name="available_intakes" placeholder="Available intakes" className={inputClass} />
      <input name="application_deadlines" placeholder="Application deadlines" className={inputClass} />
      <textarea name="english_test_requirements" rows={2} placeholder="English test requirements" className={`${inputClass} h-auto py-2`} />
      <textarea name="ielts_waiver_policy" rows={2} placeholder="IELTS waiver policy" className={`${inputClass} h-auto py-2`} />
      <textarea name="moi_acceptance" rows={2} placeholder="MOI acceptance" className={`${inputClass} h-auto py-2`} />
      <select name="status" defaultValue="active" className={inputClass}>
        <option value="active">Active</option>
        <option value="paused">Paused</option>
        <option value="closed">Closed</option>
      </select>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" name="direct_partner" className="size-4 accent-sky-600" />
        Direct partner
      </label>
      <input name="partner_contact" placeholder="Partner contact" className={inputClass} />
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Commission (Management / Admin only)
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <input name="commission_rate" type="number" step="0.0001" placeholder="Commission rate" className={inputClass} />
        <input name="payment_terms" placeholder="Payment terms" className={inputClass} />
      </div>
      <textarea name="commission_terms" rows={2} placeholder="Commission terms" className={`${inputClass} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "Saving…" : "Save university"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function EditUniversityForm({
  university,
}: {
  university: {
    id: string;
    name: string;
    short_code: string | null;
    country: string | null;
    city: string | null;
    campuses: string | null;
    institution_type: string | null;
    ranking: string | null;
    website: string | null;
    status: string;
    direct_partner: boolean;
    partner_contact: string | null;
    ielts_waiver_policy: string | null;
    moi_acceptance: string | null;
    english_test_requirements: string | null;
    available_intakes: string | null;
    application_deadlines: string | null;
    commission_rate: number | null;
    commission_terms: string | null;
    payment_terms: string | null;
  };
}) {
  const [state, action, pending] = useActionState(updateUniversityAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <input type="hidden" name="id" value={university.id} />
      <h3 className="text-sm font-bold text-slate-900">Edit university</h3>
      <input name="name" required defaultValue={university.name} className={inputClass} />
      <div className="grid gap-3 sm:grid-cols-2">
        <input name="short_code" defaultValue={university.short_code ?? ""} className={inputClass} placeholder="Short code" />
        <input name="country" defaultValue={university.country ?? ""} className={inputClass} placeholder="Country" />
        <input name="city" defaultValue={university.city ?? ""} className={inputClass} placeholder="City" />
        <input name="institution_type" defaultValue={university.institution_type ?? ""} className={inputClass} placeholder="Type" />
        <input name="ranking" defaultValue={university.ranking ?? ""} className={inputClass} placeholder="Ranking" />
        <input name="website" defaultValue={university.website ?? ""} className={inputClass} placeholder="Website" />
      </div>
      <input name="campuses" defaultValue={university.campuses ?? ""} className={inputClass} placeholder="Campuses" />
      <input name="available_intakes" defaultValue={university.available_intakes ?? ""} className={inputClass} placeholder="Intakes" />
      <input name="application_deadlines" defaultValue={university.application_deadlines ?? ""} className={inputClass} placeholder="Deadlines" />
      <textarea name="english_test_requirements" rows={2} defaultValue={university.english_test_requirements ?? ""} className={`${inputClass} h-auto py-2`} />
      <textarea name="ielts_waiver_policy" rows={2} defaultValue={university.ielts_waiver_policy ?? ""} className={`${inputClass} h-auto py-2`} />
      <textarea name="moi_acceptance" rows={2} defaultValue={university.moi_acceptance ?? ""} className={`${inputClass} h-auto py-2`} />
      <select name="status" defaultValue={university.status} className={inputClass}>
        <option value="active">Active</option>
        <option value="paused">Paused</option>
        <option value="closed">Closed</option>
      </select>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" name="direct_partner" defaultChecked={university.direct_partner} className="size-4 accent-sky-600" />
        Direct partner
      </label>
      <input name="partner_contact" defaultValue={university.partner_contact ?? ""} className={inputClass} placeholder="Partner contact" />
      <div className="grid gap-3 sm:grid-cols-2">
        <input name="commission_rate" type="number" step="0.0001" defaultValue={university.commission_rate ?? ""} className={inputClass} placeholder="Commission rate" />
        <input name="payment_terms" defaultValue={university.payment_terms ?? ""} className={inputClass} placeholder="Payment terms" />
      </div>
      <textarea name="commission_terms" rows={2} defaultValue={university.commission_terms ?? ""} className={`${inputClass} h-auto py-2`} placeholder="Commission terms" />
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "Saving…" : "Update university"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function CreateCourseForm({
  universities,
  portals,
}: {
  universities: Option[];
  portals: Option[];
}) {
  const [state, action, pending] = useActionState(createCourseAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-bold text-slate-900">Add course</h3>
      <select name="university_id" required className={inputClass} defaultValue="">
        <option value="" disabled>
          Select university
        </option>
        {universities.map((u) => (
          <option key={u.id} value={u.id}>
            {u.label}
          </option>
        ))}
      </select>
      <input name="course_name" required placeholder="Course name" className={inputClass} />
      <div className="grid gap-3 sm:grid-cols-2">
        <select name="level" defaultValue="UG" className={inputClass}>
          {["Foundation", "Year1", "Year2", "Top-up", "UG", "PG", "MBA", "Masters", "PhD", "Other"].map(
            (l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ),
          )}
        </select>
        <select name="intake_status" defaultValue="open" className={inputClass}>
          <option value="open">Intake open</option>
          <option value="closed">Intake closed</option>
        </select>
        <input name="subject_area" placeholder="Subject area" className={inputClass} />
        <input name="duration" placeholder="Duration" className={inputClass} />
        <input name="campus" placeholder="Campus" className={inputClass} />
        <input name="intakes" placeholder="Intakes" className={inputClass} />
        <input name="tuition_fee" type="number" step="0.01" placeholder="Tuition fee" className={inputClass} />
        <input name="currency" defaultValue="GBP" placeholder="Currency" className={inputClass} />
        <input name="deposit" type="number" step="0.01" placeholder="Deposit" className={inputClass} />
        <input name="programme_key" placeholder="Programme key (CSV id)" className={inputClass} />
      </div>
      <select name="application_portal_id" className={inputClass} defaultValue="">
        <option value="">No portal</option>
        {portals.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      <textarea name="academic_entry_requirements" rows={2} placeholder="Academic entry requirements" className={`${inputClass} h-auto py-2`} />
      <textarea name="english_requirements" rows={2} placeholder="English requirements" className={`${inputClass} h-auto py-2`} />
      <input name="scholarship" placeholder="Scholarship notes" className={inputClass} />
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "Saving…" : "Save course"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function CreatePortalForm() {
  const [state, action, pending] = useActionState(createApplicationPortalAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-bold text-slate-900">Add application portal</h3>
      <input name="portal_code" required placeholder="Code (e.g. UCAS)" className={inputClass} />
      <input name="full_name" required placeholder="Full name" className={inputClass} />
      <input name="login_url" placeholder="Login URL" className={inputClass} />
      <input name="contact" placeholder="Contact" className={inputClass} />
      <input name="commission_share" type="number" step="0.0001" placeholder="Commission share (Admin only)" className={inputClass} />
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "Saving…" : "Save portal"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function CreateStudentApplicationForm({
  universities,
  courses,
  portals,
}: {
  universities: Option[];
  courses: Option[];
  portals: Option[];
}) {
  const [state, action, pending] = useActionState(createStudentApplicationAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-bold text-slate-900">New student application</h3>
      <input name="student_name" required placeholder="Student name" className={inputClass} />
      <div className="grid gap-3 sm:grid-cols-2">
        <select name="university_id" className={inputClass} defaultValue="">
          <option value="">University (optional)</option>
          {universities.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>
        <select name="course_id" className={inputClass} defaultValue="">
          <option value="">Course (optional)</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <select name="portal_id" className={inputClass} defaultValue="">
          <option value="">Portal (optional)</option>
          {portals.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <input name="intake" placeholder="Intake" className={inputClass} />
        <input name="submission_date" type="date" className={inputClass} />
        <select name="application_status" defaultValue="draft" className={inputClass}>
          {APP_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </div>
      <input name="university_name" placeholder="University name override" className={inputClass} />
      <input name="course_name" placeholder="Course name override" className={inputClass} />
      <textarea name="notes" rows={2} placeholder="Notes" className={`${inputClass} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "Saving…" : "Create application"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function UpdateApplicationStatusForm({
  id,
  currentStatus,
}: {
  id: string;
  currentStatus: string;
}) {
  const [state, action, pending] = useActionState(updateStudentApplicationStatusAction, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <select name="application_status" defaultValue={currentStatus} className={`${inputClass} w-auto min-w-[12rem]`}>
        {APP_STATUSES.map((s) => (
          <option key={s} value={s}>
            {s.replaceAll("_", " ")}
          </option>
        ))}
      </select>
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "…" : "Update"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function CreateCommissionForm({
  universities,
  portals,
}: {
  universities: Option[];
  portals: Option[];
}) {
  const [state, action, pending] = useActionState(createCommissionEntryAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-bold text-slate-900">Log commission</h3>
      <input name="student_name" placeholder="Student name" className={inputClass} />
      <div className="grid gap-3 sm:grid-cols-2">
        <select name="university_id" className={inputClass} defaultValue="">
          <option value="">University</option>
          {universities.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>
        <select name="portal_id" className={inputClass} defaultValue="">
          <option value="">Portal</option>
          {portals.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <input name="expected_amount" type="number" step="0.01" required placeholder="Expected" className={inputClass} />
        <input name="received_amount" type="number" step="0.01" defaultValue="0" placeholder="Received" className={inputClass} />
        <input name="currency" defaultValue="LKR" className={inputClass} />
        <select name="status" defaultValue="expected" className={inputClass}>
          <option value="expected">Expected</option>
          <option value="invoiced">Invoiced</option>
          <option value="received">Received</option>
          <option value="disputed">Disputed</option>
          <option value="written_off">Written off</option>
        </select>
      </div>
      <textarea name="notes" rows={2} placeholder="Notes" className={`${inputClass} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "Saving…" : "Save commission"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function CreateRevenueForm() {
  const [state, action, pending] = useActionState(createRevenueEntryAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-bold text-slate-900">Log revenue</h3>
      <input name="entry_date" type="date" required className={inputClass} defaultValue={new Date().toISOString().slice(0, 10)} />
      <input name="category" required placeholder="Category (e.g. commission, fee, other)" className={inputClass} />
      <input name="amount" type="number" step="0.01" required placeholder="Amount" className={inputClass} />
      <input name="currency" defaultValue="LKR" className={inputClass} />
      <textarea name="description" rows={2} placeholder="Description" className={`${inputClass} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "Saving…" : "Save revenue"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function CreateApprovalForm() {
  const [state, action, pending] = useActionState(createCeoApprovalAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-bold text-slate-900">New CEO approval request</h3>
      <select name="request_type" defaultValue="discount" className={inputClass}>
        <option value="discount">Discount</option>
        <option value="refund">Refund</option>
        <option value="expense">Expense</option>
        <option value="other">Other</option>
      </select>
      <input name="title" required placeholder="Title" className={inputClass} />
      <div className="grid gap-3 sm:grid-cols-2">
        <input name="amount" type="number" step="0.01" placeholder="Amount" className={inputClass} />
        <input name="currency" defaultValue="LKR" className={inputClass} />
      </div>
      <textarea name="notes" rows={2} placeholder="Notes" className={`${inputClass} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btnClass}>
        {pending ? "Saving…" : "Log request"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

export function ReviewApprovalForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(reviewCeoApprovalAction, initial);
  return (
    <form action={action} className="flex flex-wrap gap-2">
      <input type="hidden" name="id" value={id} />
      <button type="submit" name="decision" value="approved" disabled={pending} className={btnClass}>
        Approve
      </button>
      <button
        type="submit"
        name="decision"
        value="rejected"
        disabled={pending}
        className="inline-flex h-10 items-center rounded-xl border border-rose-200 bg-rose-50 px-4 text-sm font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
      >
        Reject
      </button>
      <FormMessage state={state} />
    </form>
  );
}
