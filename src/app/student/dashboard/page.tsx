import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth/server";
import {
  getCounsellor,
  getLinkedStudentLead,
  getRecentNotifications,
  getStudentAdmissions,
  pipelineLabel,
} from "@/lib/student/server";

import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Student Dashboard | Global Guidance",
};

export default async function StudentDashboardPage() {
  const profile = await requireRole("student");
  const lead = await getLinkedStudentLead(profile.id);
  const [counsellor, admissions, notifications, docCount] = await Promise.all([
    getCounsellor(lead?.assigned_to ?? null),
    lead ? getStudentAdmissions(lead.id) : Promise.resolve([]),
    getRecentNotifications(profile.id, 5),
    (async () => {
      if (!lead) return 0;
      const supabase = await createClient();
      const { count } = await supabase
        .from("lead_attachments")
        .select("id", { count: "exact", head: true })
        .eq("lead_id", lead.id)
        .eq("category", "documents");
      return count ?? 0;
    })(),
  ]);

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-700 dark:text-sky-400">
          Student portal
        </p>
        <h1 className="mt-1 text-2xl font-bold text-[var(--text-primary)]">
          Welcome, {profile.fullName}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Track your application progress, documents, and messages with Global Guidance.
        </p>
      </header>

      {!lead ? (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-900 dark:text-amber-100">
          Your account is not linked to a student record yet. Please contact Global Guidance
          so staff can invite and link your lead profile.
        </section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm lg:col-span-2">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Application progress</h2>
            <p className="mt-3 text-2xl font-bold text-sky-700 dark:text-sky-300">
              {pipelineLabel(lead.pipeline_stage)}
            </p>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Interest: {lead.course_interest || "Not specified yet"}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/student/applications"
                className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold text-white hover:bg-sky-500"
              >
                View applications
              </Link>
              <Link
                href="/student/course-finder"
                className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                Browse programmes
              </Link>
              <Link
                href="/student/interests"
                className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                My Interests
              </Link>
            </div>
          </section>

          <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Your counsellor</h2>
            {counsellor ? (
              <div className="mt-3 space-y-1 text-sm">
                <p className="font-semibold text-[var(--text-primary)]">{counsellor.fullName}</p>
                <p className="text-[var(--text-secondary)]">
                  {counsellor.jobTitle || "Global Guidance Counsellor"}
                </p>
                {counsellor.email ? (
                  <p className="text-[var(--text-muted)]">{counsellor.email}</p>
                ) : null}
              </div>
            ) : (
              <p className="mt-3 text-sm text-[var(--text-muted)]">
                A counsellor will be assigned soon.
              </p>
            )}
            <Link
              href="/workspace/team-chat"
              className="mt-4 inline-flex text-xs font-semibold text-sky-700 dark:text-sky-300"
            >
              Message counsellor, HR or Admin →
            </Link>
          </section>

          <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Documents</h2>
            <p className="mt-3 text-2xl font-bold text-[var(--text-primary)]">{docCount}</p>
            <p className="text-sm text-[var(--text-secondary)]">uploaded document files</p>
            <Link
              href="/student/documents"
              className="mt-4 inline-flex text-xs font-semibold text-sky-700 dark:text-sky-300"
            >
              Open documents →
            </Link>
          </section>

          <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Applications on file</h2>
            <p className="mt-3 text-2xl font-bold text-[var(--text-primary)]">
              {admissions.length}
            </p>
            <p className="text-sm text-[var(--text-secondary)]">university applications</p>
          </section>

          <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm lg:col-span-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Latest updates</h2>
              <Link
                href="/student/notifications"
                className="text-xs font-semibold text-sky-700 dark:text-sky-300"
              >
                All
              </Link>
            </div>
            <ul className="mt-3 space-y-2">
              {notifications.length ? (
                notifications.map((n) => (
                  <li
                    key={n.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2"
                  >
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{n.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-muted)]">{n.body}</p>
                  </li>
                ))
              ) : (
                <li className="text-sm text-[var(--text-muted)]">No notifications yet.</li>
              )}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
