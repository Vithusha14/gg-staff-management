"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import Link from "next/link";
import { UserPlus, ExternalLink, GraduationCap } from "lucide-react";
import { claimStudentPortalLeadAction } from "@/app/student-actions";
import { AssignLeadDialog } from "@/components/leads/assign-lead-dialog";
import type { NewPortalLead } from "@/lib/leads/load-new-portal-leads";
import { PIPELINE_STAGES } from "@/lib/leads/pipeline-stages";
import { getLeadStatusLabel, type StaffAssignee } from "@/lib/leads/types";

function pipelineLabel(stage: string | null | undefined) {
  if (!stage) return "New Enquiry";
  return PIPELINE_STAGES.find((s) => s.value === stage)?.label ?? stage;
}

type Props = {
  leads: NewPortalLead[];
  role: "admin" | "hr_manager";
  centreBasePath: string;
  staff: StaffAssignee[];
};

export function NewPortalLeadsPanel({
  leads,
  centreBasePath,
  staff,
}: Props) {
  const router = useRouter();
  const [claimLead, setClaimLead] = useState<NewPortalLead | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function confirmClaim(staffId: string) {
    if (!claimLead) return;
    setNotice(null);
    setError(null);
    const leadId = claimLead.id;
    start(async () => {
      const res = await claimStudentPortalLeadAction(leadId, staffId);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setClaimLead(null);
      setNotice(res.message);
      router.refresh();
    });
  }

  const unassigned = leads.filter((l) => !l.assigned_to).length;

  return (
    <div className="space-y-5">
      <header className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-700 dark:text-sky-400">
          <GraduationCap className="size-3.5" />
          Student portal
        </p>
        <h1 className="mt-1 text-2xl font-bold text-[var(--text-primary)]">New Leads</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Students who self-enrolled online. Review details, then claim and assign to staff
          (source: student_portal).
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <span className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 font-semibold text-[var(--text-primary)]">
            {leads.length} total
          </span>
          <span className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 font-semibold text-amber-900 dark:text-amber-100">
            {unassigned} unassigned
          </span>
        </div>
      </header>

      {notice ? (
        <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-600">
          {error}
        </p>
      ) : null}

      {!leads.length ? (
        <p className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-card)] px-4 py-10 text-center text-sm text-[var(--text-muted)]">
          No student portal enrolments yet. When a student signs up at /signup, they show here.
        </p>
      ) : (
        <ul className="grid gap-3">
          {leads.map((lead) => (
            <li
              key={lead.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-[var(--text-primary)]">
                      {lead.student_name}
                    </h2>
                    <span className="rounded-full bg-sky-600/15 px-2 py-0.5 text-[10px] font-bold text-sky-800 dark:text-sky-200">
                      Student Portal
                    </span>
                    {!lead.assigned_to ? (
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                        Unassigned
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    {lead.student_email || "No email"}
                    {lead.student_phone ? ` · ${lead.student_phone}` : ""}
                  </p>
                  <dl className="mt-3 grid gap-2 text-xs text-[var(--text-muted)] sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <dt className="font-semibold uppercase tracking-wide">Interest</dt>
                      <dd className="mt-0.5 text-[var(--text-primary)]">
                        {lead.course_interest || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold uppercase tracking-wide">Destination</dt>
                      <dd className="mt-0.5 text-[var(--text-primary)]">
                        {lead.destination || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold uppercase tracking-wide">Stage</dt>
                      <dd className="mt-0.5 text-[var(--text-primary)]">
                        {pipelineLabel(lead.pipeline_stage)}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold uppercase tracking-wide">Status</dt>
                      <dd className="mt-0.5 text-[var(--text-primary)]">
                        {getLeadStatusLabel(lead.status)}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                    Enrolled{" "}
                    {new Date(lead.created_at).toLocaleString("en-LK", {
                      timeZone: "Asia/Colombo",
                    })}
                    {lead.assigned_to
                      ? ` · Assigned ${lead.assigned_to.slice(0, 8)}…`
                      : null}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!lead.assigned_to ? (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setClaimLead(lead);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-600 px-3 text-xs font-bold text-white hover:bg-sky-500"
                    >
                      <UserPlus className="size-3.5" />
                      Claim lead
                    </button>
                  ) : null}
                  <Link
                    href={`${centreBasePath}?lead=${lead.id}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  >
                    <ExternalLink className="size-3.5" />
                    Open in Lead Centre
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <AssignLeadDialog
        open={Boolean(claimLead)}
        leadName={claimLead?.student_name ?? "this lead"}
        staff={staff}
        pending={pending}
        title="Claim lead"
        confirmLabel="Confirm"
        onCancel={() => setClaimLead(null)}
        onConfirm={confirmClaim}
      />
    </div>
  );
}
