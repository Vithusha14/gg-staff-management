"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Flag, Pencil, Save, X } from "lucide-react";
import { PIPELINE_STAGES } from "@/lib/leads/pipeline-stages";
import {
  flagLeadAction,
  saveStaffLeadAction,
  type LeadProfileInput,
} from "../lead-profile-actions";

export type EditableLead = {
  id: string;
  name: string;
  phone: string;
  email: string;
  destination: string;
  course: string;
  studyLevel: string;
  englishTest: string;
  source: string;
  university: string;
  intake: string;
  budget: string;
  score: string;
  pipelineStage: string;
  nextAction: string;
  notes: string;
  isFlagged: boolean;
  flagReason: string;
};

const fieldLabel = "mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-400";
const fieldInput =
  "w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500";

export function LeadProfileEditor({ lead }: { lead: EditableLead }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<LeadProfileInput, "leadId">>({
    phone: lead.phone,
    email: lead.email,
    destination: lead.destination,
    course: lead.course,
    studyLevel: lead.studyLevel,
    englishTest: lead.englishTest,
    source: lead.source,
    university: lead.university,
    intake: lead.intake,
    budget: lead.budget,
    score: lead.score,
    pipelineStage: lead.pipelineStage,
    nextAction: lead.nextAction,
    notes: lead.notes,
  });
  const [flagReason, setFlagReason] = useState("");

  const set =
    (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [key]: e.target.value }));

  function save() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await saveStaffLeadAction({ leadId: lead.id, ...form });
      if (res.ok) {
        setNotice(res.message);
        setOpen(false);
        router.refresh();
      } else setError(res.message);
    });
  }

  function flag() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await flagLeadAction(lead.id, flagReason);
      if (res.ok) {
        setNotice(res.message);
        setFlagReason("");
        router.refresh();
      } else setError(res.message);
    });
  }

  return (
    <div className="mb-5 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Pencil className="h-4 w-4" aria-hidden /> Edit lead details
        </button>
        {lead.isFlagged ? (
          <span className="inline-flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300">
            <Flag className="h-3.5 w-3.5" aria-hidden /> Marked important
            {lead.flagReason ? `: ${lead.flagReason}` : ""}
          </span>
        ) : null}
      </div>
      {notice && !open ? (
        <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </p>
      ) : null}

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit lead details"
        >
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-100">{lead.name}</h2>
                <p className="text-xs text-slate-400">All fields are editable. Changes apply to this lead only.</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={fieldLabel} htmlFor="lp-phone">Phone / WhatsApp</label>
                  <input id="lp-phone" className={fieldInput} value={form.phone} onChange={set("phone")} maxLength={40} />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="lp-email">Email</label>
                  <input id="lp-email" type="email" className={fieldInput} value={form.email} onChange={set("email")} placeholder="student@example.com" />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="lp-dest">Destination</label>
                  <select id="lp-dest" className={fieldInput} value={form.destination} onChange={set("destination")}>
                    <option value="">Not set</option>
                    {["UK", "Australia", "Canada", "USA", "New Zealand", "Ireland", "Germany", "Other"].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="lp-course">Course / Program</label>
                  <input id="lp-course" className={fieldInput} value={form.course} onChange={set("course")} maxLength={160} />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="lp-level">Study level</label>
                  <select id="lp-level" className={fieldInput} value={form.studyLevel} onChange={set("studyLevel")}>
                    <option value="">Not set</option>
                    {["Foundation", "Diploma", "Undergraduate", "Postgraduate", "PhD"].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="lp-eng">IELTS / English</label>
                  <input id="lp-eng" className={fieldInput} value={form.englishTest} onChange={set("englishTest")} placeholder="e.g. IELTS 6.5 / Done" />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="lp-src">Lead source</label>
                  <input id="lp-src" className={fieldInput} value={form.source} onChange={set("source")} placeholder="e.g. Walk-In" />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="lp-uni">University / Channel</label>
                  <input id="lp-uni" className={fieldInput} value={form.university} onChange={set("university")} placeholder="e.g. Northumbria London" />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="lp-intake">Intake</label>
                  <input id="lp-intake" className={fieldInput} value={form.intake} onChange={set("intake")} placeholder="e.g. Sep 2026" />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="lp-budget">Budget (LKR)</label>
                  <input id="lp-budget" className={fieldInput} value={form.budget} onChange={set("budget")} placeholder="e.g. 2M-4M" />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="lp-score">Score / Priority (0-100)</label>
                  <input id="lp-score" inputMode="numeric" className={fieldInput} value={form.score} onChange={set("score")} maxLength={3} />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="lp-stage">Pipeline stage</label>
                  <select id="lp-stage" className={fieldInput} value={form.pipelineStage} onChange={set("pipelineStage")}>
                    {PIPELINE_STAGES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={fieldLabel} htmlFor="lp-next">Next action / Sub-status</label>
                  <input id="lp-next" className={fieldInput} value={form.nextAction} onChange={set("nextAction")} placeholder="e.g. Chase CAS today" maxLength={200} />
                </div>
                <div className="sm:col-span-2">
                  <label className={fieldLabel} htmlFor="lp-notes">Notes and history</label>
                  <textarea
                    id="lp-notes"
                    className={`${fieldInput} min-h-28`}
                    value={form.notes}
                    onChange={set("notes")}
                    maxLength={5000}
                    placeholder="Notes, conversation log, follow-up plans..."
                  />
                </div>
              </div>

              {!lead.isFlagged ? (
                <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-4">
                  <p className="flex items-center gap-2 text-sm font-bold text-red-300">
                    <Flag className="h-4 w-4" aria-hidden /> Mark as important
                  </p>
                  <p className="mt-1 text-xs text-slate-400">Admin and HR will see this lead in Red Flags.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <input
                      className={`${fieldInput} flex-1`}
                      value={flagReason}
                      onChange={(e) => setFlagReason(e.target.value)}
                      placeholder="Why is this lead important?"
                      maxLength={500}
                    />
                    <button
                      type="button"
                      onClick={flag}
                      disabled={pending || !flagReason.trim()}
                      className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      Mark important
                    </button>
                  </div>
                </div>
              ) : null}

              {error ? (
                <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                  {error}
                </p>
              ) : null}
              {notice ? (
                <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                  {notice}
                </p>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-800 px-6 py-4">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={save}
                disabled={pending}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" aria-hidden /> {pending ? "Saving..." : "Save changes"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}