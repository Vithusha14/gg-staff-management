// src/components/activity/staff-activity-center.tsx
import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Clock, LogIn, Users } from "lucide-react";
import { DECLARATIONS, TIMEZONE } from "@/app/staff/dashboard/daily-config";
import { ReportReviewActions } from "@/app/hr/daily-work-reports/report-review-actions";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { clock, dayKey, isValidDate, loadStaffDay, type DayRecord } from "@/lib/staff-activity";

type Params = Record<string, string | string[] | undefined>;
const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const card =
  "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60";
const field =
  "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

function Badge({ tone, children }: { tone: "green" | "amber" | "red" | "blue" | "slate"; children: ReactNode }) {
  const tones = {
    green: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
    amber: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
    red: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300",
    blue: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300",
    slate: "border-slate-300 bg-slate-50 text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300",
  }[tone];
  return <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tones}`}>{children}</span>;
}

function Stat({ label, value, hint, icon, top }: { label: string; value: number; hint: string; icon: ReactNode; top: string }) {
  return (
    <div className={`${card} border-t-2 px-5 py-4 ${top}`}>
      <div className="flex items-center justify-between">
        <p className="text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{value}</p>
        <span className="text-slate-400">{icon}</span>
      </div>
      <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-200">{label}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{title}</h4>
      <div className="mt-1 text-sm leading-relaxed text-slate-800 dark:text-slate-200">{children}</div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
      <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">{value}</p>
    </div>
  );
}

function ReportCard({ r }: { r: DayRecord }) {
  const pct = r.completion ?? (r.total ? Math.round((r.completed / r.total) * 100) : 0);
  const declaration = DECLARATIONS.find((d) => d.value === r.declaration)?.label;
  const hasNumbers = r.leads != null || r.registrations != null || r.offers != null;

  return (
    <article className={`${card} p-5`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
            {initials(r.staff.name)}
          </span>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{r.staff.name}</h3>
            <p className="text-xs capitalize text-slate-500 dark:text-slate-400">{r.staff.role}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {r.submittedAt ? <Badge tone={r.reportStatus === "reviewed" ? "blue" : "green"}>{r.reportStatus.replace(/_/g, " ")} · {clock(r.submittedAt)}</Badge> : <Badge tone="amber">Report pending</Badge>}
          {r.isLate ? <Badge tone="red">Late</Badge> : null}
          {r.workMode ? <Badge tone="slate">{r.workMode.replace(/_/g, " ")}</Badge> : null}
        </div>
      </header>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Mini label="Check-in" value={clock(r.checkInAt)} />
        <Mini label="Check-out" value={clock(r.checkOutAt)} />
        <Mini label="Tasks" value={`${r.completed}/${r.total}`} />
        <Mini label="Completion" value={`${pct}%`} />
      </div>

      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${r.staff.name} task completion`}
      >
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, pct)}%` }} />
      </div>

      {r.summary ? (
        <p className="mt-4 line-clamp-2 text-sm text-slate-700 dark:text-slate-300">{r.summary}</p>
      ) : null}

      <details className="group mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
        <summary className="cursor-pointer select-none text-xs font-semibold text-sky-600 hover:text-sky-700 dark:text-sky-400">
          View full report
        </summary>
        <div className="mt-4 space-y-4">
          {r.summary ? <Block title="Day summary"><p className="whitespace-pre-line">{r.summary}</p></Block> : null}

          {r.doneTasks.length > 0 ? (
            <Block title={`Tasks completed (${r.doneTasks.length})`}>
              <ul className="list-disc space-y-0.5 pl-5">
                {r.doneTasks.map((t, i) => (
                  <li key={`${t}-${i}`}>{t}</li>
                ))}
              </ul>
            </Block>
          ) : null}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Mini label="In progress" value={String(r.inProgress)} />
            <Mini label="Pending" value={String(r.pending)} />
            <Mini label="Overdue" value={String(r.overdue)} />
            {declaration ? <Mini label="Declaration" value={declaration} /> : null}
          </div>

          {hasNumbers ? (
            <div className="grid grid-cols-3 gap-2">
              <Mini label="Leads contacted" value={String(r.leads ?? 0)} />
              <Mini label="Registrations" value={String(r.registrations ?? 0)} />
              <Mini label="Offers" value={String(r.offers ?? 0)} />
            </div>
          ) : null}

          {r.incomplete ? (
            <Block title="Left incomplete">
              <p className="whitespace-pre-line">{r.incomplete}</p>
              {r.incompleteReason ? (
                <p className="mt-1 text-slate-500 dark:text-slate-400">Reason: {r.incompleteReason}</p>
              ) : null}
            </Block>
          ) : null}
          {r.blockers ? <Block title="Blockers"><p className="whitespace-pre-line">{r.blockers}</p></Block> : null}
          {r.tomorrow ? <Block title="Plan for tomorrow"><p className="whitespace-pre-line">{r.tomorrow}</p></Block> : null}
          {r.reviewComment ? <Block title="Manager comment"><p className="whitespace-pre-line">{r.reviewComment}</p></Block> : null}
          {["submitted", "under_review"].includes(r.reportStatus) ? <ReportReviewActions reportId={r.id} /> : null}
        </div>
      </details>
    </article>
  );
}

export async function StaffActivityCenter({ searchParams = {} }: { searchParams?: Params }) {
  const today = dayKey(new Date());
  const rawDate = pick(searchParams.date);
  const date = isValidDate(rawDate) ? rawDate : today;
  const rawView = pick(searchParams.view);
  const view = rawView === "pending" || rawView === "all" ? rawView : "submitted";
  const staffId = pick(searchParams.staff) ?? "";

  const data = await loadStaffDay(date);
  const records = data.records.filter(
    (r) =>
      (!staffId || r.staff.id === staffId) &&
      (view === "all" || (view === "submitted" ? Boolean(r.submittedAt) : !r.submittedAt)),
  );

  const dateLabel = new Date(`${date}T12:00:00+05:30`).toLocaleDateString("en-GB", {
    timeZone: TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Daily reports"
        title="Staff activity"
        description={`Reports and task progress filed by staff on ${dateLabel}.`}
      />

      <form method="get" className={`${card} flex flex-wrap items-end gap-3 p-4`}>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Date
          <input type="date" name="date" defaultValue={date} max={today} className={`${field} mt-1 block`} />
        </label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Staff
          <select name="staff" defaultValue={staffId} className={`${field} mt-1 block`}>
            <option value="">All staff</option>
            {data.staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Show
          <select name="view" defaultValue={view} className={`${field} mt-1 block`}>
            <option value="submitted">Submitted reports</option>
            <option value="pending">Checked in, no report</option>
            <option value="all">Everyone who checked in</option>
          </select>
        </label>
        <button
          type="submit"
          className="rounded-xl bg-sky-600 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          Apply
        </button>
      </form>

      {data.loadFailed ? (
        <p role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          Some activity data could not be loaded. Refresh the page or contact an administrator if this continues.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Active staff" value={data.counts.expected} hint="Expected today" icon={<Users className="h-5 w-5" aria-hidden />} top="border-t-sky-500" />
        <Stat label="Checked in" value={data.counts.checkedIn} hint="Attendance recorded" icon={<LogIn className="h-5 w-5" aria-hidden />} top="border-t-emerald-500" />
        <Stat label="Reports filed" value={data.counts.submitted} hint="End-of-day submitted" icon={<CheckCircle2 className="h-5 w-5" aria-hidden />} top="border-t-violet-500" />
        <Stat label="Late arrivals" value={data.counts.late} hint="After the cut-off" icon={<Clock className="h-5 w-5" aria-hidden />} top="border-t-amber-500" />
      </div>

      {records.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-12 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
          No matching reports for this day.
        </p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {records.map((r) => (
            <ReportCard key={r.staff.id} r={r} />
          ))}
        </div>
      )}

      {(data.awaiting.length > 0 || data.notCheckedIn.length > 0) && !staffId ? (
        <section className={`${card} space-y-4 p-5`}>
          {data.awaiting.length > 0 ? (
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Waiting for report</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {data.awaiting.map((r) => (
                  <Badge key={r.staff.id} tone="amber">{r.staff.name}</Badge>
                ))}
              </div>
            </div>
          ) : null}
          {data.notCheckedIn.length > 0 ? (
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Not checked in</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {data.notCheckedIn.map((s) => (
                  <Badge key={s.id} tone="slate">{s.name}</Badge>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
