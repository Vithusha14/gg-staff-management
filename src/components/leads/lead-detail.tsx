import Link from "next/link";
import { ArrowLeft, CalendarClock, Pencil, UserRound } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { AdminLeadDeleteButton } from "@/components/leads/admin-lead-delete-button";
import { CeoNotesPanel } from "@/components/leads/ceo-notes-panel";
import { LeadFollowupForm } from "@/components/leads/lead-followup-form";
import {
  LeadInterestUpdatesPanel,
  LeadStudentInterestsPanel,
} from "@/components/leads/lead-student-interests";
import { LeadStatusForm } from "@/components/leads/lead-status-form";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { HistoryBackButton } from "@/components/navigation/history-back";
import { getStaffAssignee } from "@/lib/leads/server";
import {
  getAssigneeName,
  getLeadStatusLabel,
  type Lead,
  type LeadActivity,
  type LeadFollowup,
} from "@/lib/leads/types";
import type { AppRole } from "@/lib/auth/types";

export function LeadDetail({
  lead,
  followups,
  followupsFailed,
  activities,
  activityFailed,
  role,
  basePath,
  destination = null,
  studentUserId = null,
  university = null,
  interestType = null,
  interestSubmittedAt = null,
  ceoNotes = null,
}: {
  lead: Lead;
  followups: LeadFollowup[];
  followupsFailed: boolean;
  activities: LeadActivity[];
  activityFailed: boolean;
  role: AppRole;
  basePath: string;
  destination?: string | null;
  studentUserId?: string | null;
  university?: string | null;
  interestType?: string | null;
  interestSubmittedAt?: string | null;
  ceoNotes?: string | null;
}) {
  return (
    <div className="space-y-6">
      <HistoryBackButton
        fallbackHref={basePath}
        className="inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:text-sky-950 dark:text-sky-300"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to leads
      </HistoryBackButton>
      <SectionHeading
        eyebrow={`Lead · ${getLeadStatusLabel(lead.status)}`}
        title={lead.student_name}
        description="Review contact details, assignment, internal notes, and follow-up history."
        action={
          role === "admin" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`${basePath}/${lead.id}/edit`}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                <Pencil aria-hidden="true" className="size-4" />
                Edit lead
              </Link>
              <AdminLeadDeleteButton
                leadId={lead.id}
                leadName={lead.student_name}
                redirectTo={basePath}
              />
            </div>
          ) : undefined
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-base font-bold text-slate-900">Lead details</h2>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <Detail label="Email" value={lead.student_email} />
              <Detail label="Phone" value={lead.student_phone} />
              <Detail label="Course interest" value={lead.course_interest} />
              <Detail label="Destination" value={destination} />
              <Detail label="Source" value={lead.source} />
              <Detail
                label="Created"
                value={new Date(lead.created_at).toLocaleString("en-LK", {
                  timeZone: "Asia/Colombo",
                })}
              />
              <Assignee assignedTo={lead.assigned_to} />
            </dl>
            <div className="mt-5 border-t border-slate-100 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Internal notes
              </h3>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                {lead.notes || "No internal notes"}
              </p>
            </div>
          </section>

          {role === "admin" ? (
            <CeoNotesPanel leadId={lead.id} initialNotes={ceoNotes} />
          ) : null}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <LeadStudentInterestsPanel
              leadId={lead.id}
              studentUserId={studentUserId}
              studentName={lead.student_name}
              courseInterest={lead.course_interest}
              destination={destination}
              university={university}
              interestType={interestType}
              interestSubmittedAt={interestSubmittedAt}
            />
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <LeadInterestUpdatesPanel
              leadId={lead.id}
              followups={followups}
              studentName={lead.student_name}
            />
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5 flex items-center gap-2">
              <CalendarClock aria-hidden="true" className="size-5 text-sky-700" />
              <h2 className="text-base font-bold text-slate-900">Follow-up history</h2>
            </div>
            <p className="mb-5 text-xs leading-5 text-slate-500">
              Logged interactions are shown chronologically. The current schema
              records a next follow-up date but does not track completion
              separately, so a date alone is not treated as an open overdue task.
            </p>
            {followupsFailed ? (
              <p role="alert" className="text-sm text-red-700">
                Follow-up history could not be loaded. Confirm the database
                workflow migration and access policies.
              </p>
            ) : followups.length === 0 ? (
              <EmptyState
                title="No follow-ups yet"
                description="Call notes, outcomes, and scheduled next contact times will appear here."
              />
            ) : (
              <ol className="space-y-4">
                {followups.map((followup) => (
                  <li
                    key={followup.id}
                    className="border-l-2 border-sky-200 pl-4"
                  >
                    <p className="text-sm font-semibold capitalize text-slate-900">
                      {followup.interaction_type}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                      {followup.notes}
                    </p>
                    {followup.outcome ? (
                      <p className="mt-2 text-xs text-slate-600">
                        <span className="font-semibold">Outcome:</span> {followup.outcome}
                      </p>
                    ) : null}
                    {followup.next_followup_at ? (
                      <p className="mt-2 text-xs font-medium text-sky-800">
                        Next follow-up:{" "}
                        {new Date(followup.next_followup_at).toLocaleString("en-LK", {
                          timeZone: "Asia/Colombo",
                        })}
                      </p>
                    ) : null}
                    <p className="mt-2 text-[11px] text-slate-400">
                      {new Date(followup.created_at).toLocaleString("en-LK", {
                        timeZone: "Asia/Colombo",
                      })}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-base font-bold text-slate-900">Activity timeline</h2>
            <p className="mt-1 text-xs text-slate-500">
              Events are read from the database audit log; unavailable before-and-after values are not inferred.
            </p>
            {activityFailed ? (
              <p role="alert" className="mt-4 text-sm text-red-700">
                Lead activity could not be loaded.
              </p>
            ) : activities.length === 0 ? (
              <p className="mt-4 text-sm text-slate-600">No recorded activity is available.</p>
            ) : (
              <ol className="mt-5 space-y-4">
                {activities.map((activity) => {
                  const entity = activity.entity_type === "leads" ? "Lead" : "Follow-up";
                  const title = activity.action === "insert"
                    ? activity.entity_type === "leads" ? "Lead created" : "Follow-up recorded"
                    : activity.action === "update"
                      ? `${entity} updated`
                      : `${entity} deleted`;
                  return (
                    <li key={activity.id} className="border-l-2 border-slate-200 pl-4">
                      <p className="text-sm font-semibold text-slate-900">{title}</p>
                      {activity.metadata.changed_fields?.length ? (
                        <p className="mt-1 text-xs text-slate-600">
                          Changed fields: {activity.metadata.changed_fields.join(", ")}
                        </p>
                      ) : null}
                      <p className="mt-1 text-xs text-slate-500">
                        {activity.actor_name || "Unknown actor"} ·{" "}
                        {new Date(activity.created_at).toLocaleString("en-LK", {
                          timeZone: "Asia/Colombo",
                        })}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          {role === "staff" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-base font-bold text-slate-900">Update status</h2>
              <LeadStatusForm lead={lead} />
            </section>
          ) : null}
          {role === "admin" || role === "staff" ? (
            <section id="followup-form" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-base font-bold text-slate-900">Log a follow-up</h2>
              <LeadFollowupForm leadId={lead.id} />
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

async function Assignee({ assignedTo }: { assignedTo: string | null }) {
  const staff = await getStaffAssignee(assignedTo);
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Assigned to
      </dt>
      <dd className="mt-1 flex items-center gap-2 text-sm text-slate-800">
        <UserRound aria-hidden="true" className="size-4 text-slate-400" />
        {staff ? getAssigneeName(staff) : "Unassigned"}
      </dd>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-slate-800">{value || "Not provided"}</dd>
    </div>
  );
}
