import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { LeaveRequestForm, LeaveReviewForm } from "@/components/leave/leave-forms";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { ApplyPanel, DownloadCsvButton, LeaveTabs } from "./leave-tabs";
import {
  EMERGENCY_CAP,
  EMERGENCY_PER_EVENT,
  ENTITLEMENT,
  REGISTER_ROLES,
  RULES,
  STATUS_CLASS,
  STATUS_LABEL,
  computeBalance,
  fmtDate,
  fmtDays,
  personCode,
  personName,
  toRequest,
  typeLabel,
  type LeaveRequest,
  type Row,
} from "./leave-logic";


export const instant = false;
export const metadata: Metadata = { title: "HR Leave | Global Guidance" };

const card = "rounded-xl border border-[var(--border)] bg-[var(--bg-card)]";

/* ------------------------------------------------------------------ */
/* Small server-side UI pieces                                         */
/* ------------------------------------------------------------------ */

function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold ${
        STATUS_CLASS[status] ?? "bg-slate-500/15 text-[var(--text-secondary)]"
      }`}
    >
      {STATUS_LABEL[status] ?? status.replace(/_/g, " ")}
    </span>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className={`${card} px-5 py-4`}>
      <p className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">{value}</p>
      <p className="mt-1 text-xs text-[var(--text-muted)]">{label}</p>
    </div>
  );
}

function RequestCard({
  r,
  name,
  children,
}: {
  r: LeaveRequest;
  name?: string;
  children?: React.ReactNode;
}) {
  return (
    <article className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{typeLabel(r.type)} leave</h3>
        <StatusPill status={r.status} />
      </div>
      <p className="mt-1 text-xs text-[var(--text-muted)]">
        {fmtDate(r.start)} - {fmtDate(r.end)} · {fmtDays(r.days)} {r.days === 1 ? "day" : "days"}
        {name ? ` · ${name}` : ""}
      </p>
      {r.reason ? (
        <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-secondary)]">
          {r.reason}
        </p>
      ) : null}
      {r.hrRecommendation ? (
        <p className="mt-2.5 text-xs text-[var(--text-muted)]">
          HR recommendation:{" "}
          <span className="font-semibold capitalize text-[var(--text-primary)]">
            {r.hrRecommendation.replace(/_/g, " ")}
          </span>
          {r.hrNote ? ` · ${r.hrNote}` : ""}
        </p>
      ) : null}
      {r.adminNote ? (
        <p className="mt-1.5 text-xs text-[var(--text-muted)]">CEO note: {r.adminNote}</p>
      ) : null}
      {children ? <div className="mt-3">{children}</div> : null}
    </article>
  );
}

function ApprovalGroup({
  title,
  hint,
  empty,
  children,
  count,
}: {
  title: string;
  hint?: string;
  empty: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section className={`${card} p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
        {hint ? <p className="text-xs text-[var(--text-muted)]">{hint}</p> : null}
      </div>
      {count === 0 ? (
        <p className="mt-2 text-sm text-[var(--text-muted)]">{empty}</p>
      ) : (
        <div className="mt-3 space-y-3">{children}</div>
      )}
    </section>
  );
}

const th =
  "whitespace-nowrap border-b border-[var(--border)] px-3 py-2.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]";
const td = "whitespace-nowrap px-3 py-2.5 text-sm text-[var(--text-secondary)]";

function PageSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true">
      <div className="h-8 w-40 rounded-lg bg-[var(--bg-elevated)]" />
      <div className="h-4 w-96 max-w-full rounded bg-[var(--bg-elevated)]" />
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-9 w-32 rounded-full bg-[var(--bg-elevated)]" />
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 rounded-xl bg-[var(--bg-elevated)]" />
        ))}
      </div>
      <div className="h-64 rounded-xl bg-[var(--bg-elevated)]" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

async function LeaveContent() {
  const profile = await requireRole("hr_manager");
  const supabase = await createClient();

  const year = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric" })
    .format(new Date())
    .slice(0, 4);

  const [leaveRes, profilesRes] = await Promise.all([
    supabase.from("leave_requests").select("*").order("created_at", { ascending: false }).limit(500),
    supabase.from("profiles").select("*"),
  ]);

  const loadError = leaveRes.error?.message ?? profilesRes.error?.message ?? null;

  const requests = ((leaveRes.data ?? []) as Row[])
    .map(toRequest)
    .filter((r): r is LeaveRequest => r !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const profileRows = (profilesRes.data ?? []) as Row[];
  const nameById = new Map(profileRows.map((p) => [String(p.id), personName(p)]));

  const people = profileRows
    .filter((p) => {
      const role = typeof p.role === "string" ? p.role : "";
      const status = typeof p.employment_status === "string" ? p.employment_status : null;
      return REGISTER_ROLES.includes(role) && (status === null || status === "active");
    })
    .map((p) => ({ id: String(p.id), name: personName(p), code: personCode(p) }))
    .sort((a, b) => (a.code ?? "~").localeCompare(b.code ?? "~") || a.name.localeCompare(b.name));

  const nameOf = (id: string) => nameById.get(id) ?? "Team member";

  /* ---- my leave ---- */
  const mine = requests.filter((r) => r.employeeId === profile.id);
  const myBalance = computeBalance(requests, profile.id, year);

  /* ---- approvals ---- */
  const waitingHr = requests.filter((r) => r.status === "pending_hr");
  const waitingCeo = requests.filter((r) => r.status === "pending_admin");
  const decided = requests
    .filter((r) => ["approved", "rejected", "cancelled"].includes(r.status))
    .slice(0, 10);
  const reviewableCount = waitingHr.filter((r) => r.employeeId !== profile.id).length;

  /* ---- register ---- */
  const register = requests.filter((r) => r.start.slice(0, 4) === year);
  const registerRows = register.map((r) => {
    const approved = r.status === "approved";
    return {
      r,
      name: nameOf(r.employeeId),
      charged: approved && r.kind === "annual_casual" ? r.days : 0,
      noPay: approved && r.kind === "no_pay" ? r.days : 0,
    };
  });

  const csvHeader = [
    "Staff",
    "Type",
    "From",
    "To",
    "Days",
    "Status",
    "HR recommendation",
    "Charged to balance",
    "No-pay",
    "Applied",
  ];
  const csvRows = registerRows.map(({ r, name, charged, noPay }) => [
    name,
    typeLabel(r.type),
    r.start,
    r.end,
    fmtDays(r.days),
    STATUS_LABEL[r.status] ?? r.status,
    r.hrRecommendation?.replace(/_/g, " ") ?? "",
    charged ? fmtDays(charged) : "",
    noPay ? fmtDays(noPay) : "",
    r.createdAt.slice(0, 10),
  ]);

  /* ------------------------------------------------------------------ */
  /* Panels                                                              */
  /* ------------------------------------------------------------------ */

  const minePanel = (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          value={`${fmtDays(myBalance.left)} / ${ENTITLEMENT}`}
          label={`Annual + casual days left in ${year}`}
        />
        <Stat
          value={fmtDays(myBalance.emergencyLeft)}
          label={`Emergency days left (cap ${EMERGENCY_CAP}, up to ${EMERGENCY_PER_EVENT} per event)`}
        />
        <Stat value={fmtDays(myBalance.pendingAll)} label="Days waiting for approval" />
      </div>

      <ApplyPanel note="Leave counts as approved only when the CEO has signed Part B before it starts. A verbal OK or a WhatsApp message is not approval.">
        <LeaveRequestForm />
      </ApplyPanel>

      {mine.length === 0 ? (
        <p className={`${card} px-5 py-5 text-sm text-[var(--text-muted)]`}>
          You have not applied for leave yet.
        </p>
      ) : (
        <div className="space-y-3">
          {mine.map((r) => (
            <RequestCard key={r.id} r={r}>
              {r.status === "pending_hr" ? <LeaveReviewForm id={r.id} mode="cancel" /> : null}
            </RequestCard>
          ))}
        </div>
      )}

      <section className={`${card} p-5`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">The rules in one place (GG-HR-002)</h2>
          <Link
            href="/hr/policies"
            className="text-xs font-medium text-indigo-400 transition-colors hover:text-indigo-300"
          >
            Read the full policy
          </Link>
        </div>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text-secondary)] marker:text-[var(--text-muted)]">
          {RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </section>
    </div>
  );

  const approvalsPanel = (
    <div className="space-y-4">
      <ApprovalGroup
        title="Waiting for HR to review"
        hint="Check balance and records, then send your recommendation"
        empty="Nothing waiting."
        count={waitingHr.length}
      >
        {waitingHr.map((r) => (
          <RequestCard key={r.id} r={r} name={nameOf(r.employeeId)}>
            {r.employeeId === profile.id ? (
              <p className="text-xs text-[var(--text-muted)]">
                This is your own request. It is reviewed by someone else.
              </p>
            ) : (
              <LeaveReviewForm id={r.id} mode="hr" />
            )}
          </RequestCard>
        ))}
      </ApprovalGroup>

      <ApprovalGroup
        title="Waiting for the CEO (Part B)"
        hint="Decided within 1 working day"
        empty="Nothing waiting."
        count={waitingCeo.length}
      >
        {waitingCeo.map((r) => (
          <RequestCard key={r.id} r={r} name={nameOf(r.employeeId)} />
        ))}
      </ApprovalGroup>

      <ApprovalGroup title="Recently decided" empty="None." count={decided.length}>
        {decided.map((r) => (
          <RequestCard key={r.id} r={r} name={nameOf(r.employeeId)} />
        ))}
      </ApprovalGroup>
    </div>
  );

  const registerPanel = (
    <div className="space-y-4">
      <section className={`${card} p-5`}>
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Balances - {year}</h2>
        {people.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--text-muted)]">No staff found.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr>
                  <th className={th}>Staff</th>
                  <th className={`${th} text-right`}>Annual + casual</th>
                  <th className={`${th} text-right`}>Taken</th>
                  <th className={`${th} text-right`}>Pending</th>
                  <th className={`${th} text-right`}>Left</th>
                  <th className={`${th} text-right`}>Emergency used</th>
                  <th className={`${th} text-right`}>Beyond entitlement</th>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => {
                  const b = computeBalance(requests, p.id, year);
                  return (
                    <tr key={p.id} className="border-b border-[var(--border)] last:border-0">
                      <td className={td}>
                        <span className="font-medium text-[var(--text-primary)]">{p.name}</span>
                        {p.code ? <span className="ml-2 text-[var(--text-muted)]">{p.code}</span> : null}
                      </td>
                      <td className={`${td} text-right`}>{ENTITLEMENT}</td>
                      <td className={`${td} text-right`}>{fmtDays(b.taken)}</td>
                      <td className={`${td} text-right`}>{fmtDays(b.pending)}</td>
                      <td className={`${td} text-right font-semibold text-[var(--text-primary)]`}>
                        {fmtDays(b.left)}
                      </td>
                      <td className={`${td} text-right`}>
                        {fmtDays(b.emergencyUsed)} / {EMERGENCY_CAP}
                      </td>
                      <td
                        className={`${td} text-right ${b.beyond > 0 ? "font-semibold text-rose-400" : ""}`}
                      >
                        {b.beyond > 0 ? fmtDays(b.beyond) : "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-[var(--text-muted)]">
          Left = {ENTITLEMENT} − days taken (approved only; pending days are not deducted yet).
          First-year joiners are pro-rated under GG-HR-002, so adjust those manually.
        </p>
      </section>

      <section className={`${card} p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Leave Register</h2>
          <DownloadCsvButton
            filename={`leave-register-${year}.csv`}
            header={csvHeader}
            rows={csvRows}
          />
        </div>
        {registerRows.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--text-muted)]">No leave recorded this year.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left">
              <thead>
                <tr>
                  <th className={th}>Staff</th>
                  <th className={th}>Type</th>
                  <th className={th}>From</th>
                  <th className={th}>To</th>
                  <th className={`${th} text-right`}>Days</th>
                  <th className={th}>Status</th>
                  <th className={th}>HR recommendation</th>
                  <th className={`${th} text-right`}>Charged</th>
                  <th className={`${th} text-right`}>No-pay</th>
                  <th className={th}>Applied</th>
                </tr>
              </thead>
              <tbody>
                {registerRows.map(({ r, name, charged, noPay }) => (
                  <tr key={r.id} className="border-b border-[var(--border)] last:border-0">
                    <td className={`${td} font-medium text-[var(--text-primary)]`}>{name}</td>
                    <td className={td}>{typeLabel(r.type)}</td>
                    <td className={td}>{fmtDate(r.start)}</td>
                    <td className={td}>{fmtDate(r.end)}</td>
                    <td className={`${td} text-right`}>{fmtDays(r.days)}</td>
                    <td className={td}>
                      <StatusPill status={r.status} />
                    </td>
                    <td className={`${td} capitalize`}>
                      {r.hrRecommendation?.replace(/_/g, " ") ?? "-"}
                    </td>
                    <td className={`${td} text-right`}>{charged ? fmtDays(charged) : "-"}</td>
                    <td className={`${td} text-right`}>{noPay ? fmtDays(noPay) : "-"}</td>
                    <td className={td}>{fmtDate(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );

  return (
    <div className="space-y-5 text-[var(--text-primary)]">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-[28px]">Leave</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Leave Application Form GG-HR-F01 - Part A employee · HR review · Part B CEO decision
        </p>
      </div>

      {loadError ? (
        <p
          role="alert"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
        >
          Some leave data could not be loaded ({loadError}). Figures may be incomplete.
        </p>
      ) : null}

      <LeaveTabs
        approvalsBadge={reviewableCount}
        mine={minePanel}
        approvals={approvalsPanel}
        register={registerPanel}
      />
    </div>
  );
}

export default function HrLeavePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LeaveContent />
    </Suspense>
  );
}