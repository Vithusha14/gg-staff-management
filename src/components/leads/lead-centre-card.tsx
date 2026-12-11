
"use client";

import { useRouter } from "next/navigation";
import {
  Bell,
  CalendarClock,
  CalendarDays,
  MessageSquareText,
  Phone,
  UserRound,
} from "lucide-react";
import type { ReactNode } from "react";
import type {
  Lead,
  LeadApplication,
  LeadCardFollowup,
  StaffAssignee,
} from "@/lib/leads/types";
import { getAssigneeName } from "@/lib/leads/types";
import { LeadAssignmentForm } from "@/components/leads/lead-assignment-form";
import { LeadStageSelect } from "@/components/leads/lead-stage-select";

function ActionLink({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      title={label}
      aria-label={label}
      onClick={(event) => event.stopPropagation()}
      className="inline-flex size-8 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-muted)] transition hover:border-sky-400 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500"
    >
      {children}
    </a>
  );
}

export function LeadCentreCard({
  lead,
  profileHref,
  applications,
  followups,
  staff,
}: {
  lead: Lead;
  profileHref: string;
  applications: LeadApplication[];
  followups: LeadCardFollowup[];
  staff: StaffAssignee[];
}) {
  const router = useRouter();
  const owner = staff.find((person) => person.id === lead.assigned_to) ?? null;

  const ownerName = !lead.assigned_to
    ? "Unassigned"
    : owner
      ? getAssigneeName(owner)
      : "Assigned staff member";

  const latestFollowup = followups.find((item) => item.lead_id === lead.id);
  const source = lead.source?.trim() || "";
  const sourceKey = source.toLowerCase();

  const sourceClass =
    sourceKey === "organic"
      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
      : sourceKey === "inorganic"
        ? "border-violet-200 bg-violet-50 text-violet-900"
        : "border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]";

  function navigateToProfile() {
    router.push(profileHref);
  }

  return (
    <article
      role="link"
      tabIndex={0}
      aria-label={`Open lead profile for ${lead.student_name}`}
      onClick={navigateToProfile}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;

        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          navigateToProfile();
        }
      }}
      className="lead-card cursor-pointer space-y-4 outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-800"
          >
            {lead.student_name.trim().charAt(0).toUpperCase() || "?"}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-base font-bold text-[var(--text-primary)]">
                {lead.student_name}
              </span>

              <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold capitalize text-sky-900">
                Status: {lead.status}
              </span>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[var(--text-muted)]">
              <span className="break-all font-mono" title={lead.id}>
                ID: {lead.id}
              </span>

              <span className={`rounded-full border px-2 py-0.5 ${sourceClass}`}>
                {source || "Source not recorded"}
              </span>
            </div>
          </div>
        </div>

        <div
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <LeadStageSelect leadId={lead.id} status={lead.status} />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {!lead.assigned_to ? (
          <span className="lead-flag">Unassigned</span>
        ) : null}

        {!lead.student_email && !lead.student_phone ? (
          <span className="lead-flag">No contact</span>
        ) : null}
      </div>

      <div className="grid gap-3 border-t border-[var(--border)] pt-3 sm:grid-cols-2 xl:grid-cols-4">
        <InfoGroup title="Contact">
          {lead.student_phone ? (
            <a
              href={`tel:${lead.student_phone}`}
              onClick={(event) => event.stopPropagation()}
              className="block truncate text-xs font-semibold text-sky-700 hover:underline"
            >
              {lead.student_phone}
            </a>
          ) : (
            <span className="block text-xs text-[var(--text-muted)]">No phone</span>
          )}

          {lead.student_email ? (
            <a
              href={`mailto:${lead.student_email}`}
              onClick={(event) => event.stopPropagation()}
              className="mt-1 block break-all text-xs font-medium text-[var(--text-primary)] hover:underline"
            >
              {lead.student_email}
            </a>
          ) : (
            <span className="mt-1 block text-xs text-[var(--text-muted)]">
              No email
            </span>
          )}
        </InfoGroup>

        <InfoGroup title="Academic">
          <p className="text-xs font-medium text-[var(--text-primary)]">Highest education: -</p>
          <p className="mt-1 text-xs font-medium text-[var(--text-primary)]">English test: -</p>
        </InfoGroup>

        <InfoGroup title="Preferences">
          <p className="text-xs font-medium text-[var(--text-primary)]">
            Course: {lead.course_interest || "-"}
          </p>
        </InfoGroup>

        <InfoGroup title="Tags">
          <p className="text-xs font-medium text-[var(--text-secondary)]">-</p>
        </InfoGroup>
      </div>

      <div className="border-t border-[var(--border)] pt-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
          Application status
        </p>

        {applications.length ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {applications.map((application) => (
              <span
                key={application.id}
                className="rounded-md border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-1 text-xs font-medium text-[var(--text-primary)]"
              >
                {application.application_number} · {application.program} ·{" "}
                {application.status}
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">No Applications</p>
        )}
      </div>

      <footer className="flex flex-col gap-3 border-t border-[var(--border)] pt-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-medium text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays aria-hidden="true" className="size-3.5" />
            {new Date(lead.created_at).toLocaleString("en-GB", {
              timeZone: "Asia/Colombo",
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>

          <span className="inline-flex items-center gap-1.5">
            <UserRound aria-hidden="true" className="size-3.5" />
            {ownerName}
          </span>

          <span>Source: {source || "Not recorded"}</span>

          {latestFollowup?.next_followup_at ? (
            <span className="inline-flex items-center gap-1">
              <CalendarClock aria-hidden="true" className="size-3.5" />
              Follow-up:{" "}
              {new Date(latestFollowup.next_followup_at).toLocaleString(
                "en-GB",
                {
                  timeZone: "Asia/Colombo",
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                },
              )}
            </span>
          ) : null}
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5"
          onClick={(event) => event.stopPropagation()}
        >
          <a
            href={profileHref}
            className="lead-chip h-8 px-2.5 text-[11px]"
            onClick={(event) => event.stopPropagation()}
          >
            User Profile
          </a>

          <ActionLink
            href={`${profileHref}#followup-form`}
            label="Add note"
          >
            <MessageSquareText aria-hidden="true" className="size-4" />
          </ActionLink>

          <ActionLink
            href={`${profileHref}#followup-form`}
            label="Set reminder"
          >
            <Bell aria-hidden="true" className="size-4" />
          </ActionLink>

          {lead.student_phone ? (
            <ActionLink href={`tel:${lead.student_phone}`} label="Call">
              <Phone aria-hidden="true" className="size-4" />
            </ActionLink>
          ) : null}

          {staff.length ? (
            <details
              className="relative"
              onClick={(event) => event.stopPropagation()}
            >
              <summary
                title="Assign or reassign counsellor"
                aria-label="Assign or reassign counsellor"
                className="inline-flex size-8 cursor-pointer list-none items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <UserRound aria-hidden="true" className="size-4" />
              </summary>

              <div className="absolute right-0 z-10 mt-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-3 shadow-xl">
                <LeadAssignmentForm
                  leadId={lead.id}
                  assignedTo={lead.assigned_to}
                  staff={staff}
                />
              </div>
            </details>
          ) : null}
        </div>
      </footer>
    </article>
  );
}

function InfoGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
        {title}
      </p>
      {children}
    </div>
  );
}
