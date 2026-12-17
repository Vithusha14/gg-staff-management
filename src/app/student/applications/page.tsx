import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/server";
import {
  getCounsellor,
  getLinkedStudentLead,
  getStudentAdmissions,
  pipelineLabel,
} from "@/lib/student/server";


export const instant = false;
export const metadata: Metadata = {
  title: "My Applications | Global Guidance",
};

const ADMISSION_LABELS: Record<string, string> = {
  applied: "Submitted to University",
  documents_pending: "Documents Pending",
  under_review: "Under Review",
  accepted: "Offer / Accepted",
  rejected: "Rejected",
  enrolled: "Enrolled",
  withdrawn: "Withdrawn",
};

export default async function StudentApplicationsPage() {
  const profile = await requireRole("student");
  const lead = await getLinkedStudentLead(profile.id);
  const [admissions, counsellor] = await Promise.all([
    lead ? getStudentAdmissions(lead.id) : Promise.resolve([]),
    getCounsellor(lead?.assigned_to ?? null),
  ]);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">My Applications</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Read-only view of your enquiry progress and university applications.
        </p>
      </header>

      {!lead ? (
        <p className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 text-sm text-[var(--text-muted)]">
          No linked student record yet.
        </p>
      ) : (
        <>
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Overall progress</h2>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Pipeline stage
                </dt>
                <dd className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  {pipelineLabel(lead.pipeline_stage)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Interest
                </dt>
                <dd className="mt-1 text-sm text-[var(--text-primary)]">
                  {lead.course_interest || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Counsellor
                </dt>
                <dd className="mt-1 text-sm text-[var(--text-primary)]">
                  {counsellor?.fullName || "Unassigned"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Reference
                </dt>
                <dd className="mt-1 font-mono text-xs text-[var(--text-secondary)]">{lead.id}</dd>
              </div>
            </dl>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              University applications ({admissions.length})
            </h2>
            {!admissions.length ? (
              <p className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-card)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
                No university applications have been created yet. Your counsellor will update this
                as your case progresses.
              </p>
            ) : (
              <ul className="grid gap-3">
                {admissions.map((app) => (
                  <li
                    key={app.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[var(--text-primary)]">{app.program}</p>
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          Ref {app.application_number}
                        </p>
                      </div>
                      <span className="rounded-full bg-sky-600/15 px-2.5 py-1 text-[11px] font-bold text-sky-800 dark:text-sky-200">
                        {ADMISSION_LABELS[app.status] ?? app.status}
                      </span>
                    </div>
                    <p className="mt-3 text-xs text-[var(--text-secondary)]">
                      Updated{" "}
                      {new Date(app.updated_at).toLocaleString("en-LK", {
                        timeZone: "Asia/Colombo",
                      })}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
