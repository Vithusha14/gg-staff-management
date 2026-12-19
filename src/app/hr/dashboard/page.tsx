import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CircleCheck,
  ClipboardList,
  Clock3,
  FileText,
  UserMinus,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

import { CheckInControl, CheckOutControl } from "@/components/attendance/attendance-controls";
import { requireRole } from "@/lib/auth/server";
import { listUpcomingEvents } from "@/lib/events/queries";
import { createClient } from "@/lib/supabase/server";
import { readDelegationStatusForRequest } from "@/lib/supabase/impersonation";
import { colomboDate as attendanceToday } from "@/lib/attendance/today";
import { HrDateFilter } from "./date-filter";

export const instant = false;

export const metadata: Metadata = {
  title: "HR Dashboard | Global Guidance",
};

/* ------------------------------------------------------------------ */
/* Defensive row helpers                                               */
/* Columns are read with fallbacks, so a missing column never breaks   */
/* the whole page (select("*") is used instead of a fixed column list) */
/* ------------------------------------------------------------------ */

type Row = Record<string, unknown>;

function str(row: Row, keys: string[]): string | null {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "string" && v.trim() !== "") return v.trim();
  }
  return null;
}

function num(row: Row, keys: string[]): number | null {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) {
      return Number(v);
    }
  }
  return null;
}

function hasAnyKey(rows: Row[], keys: string[]) {
  return rows.some((r) => keys.some((k) => k in r));
}

const PERSON_KEYS = ["user_id", "staff_id", "profile_id", "employee_id"];
const NAME_KEYS = ["full_name", "name", "display_name"];
const POLICY_KEYS = [
  "hr_policy_accepted_at",
  "policy_accepted_at",
  "policies_accepted_at",
  "hr_policies_accepted_at",
];
const JOIN_KEYS = ["join_date", "joined_at", "date_of_joining", "hire_date"];

type Person = {
  id: string;
  name: string;
  title: string | null;
  department: string | null;
  code: string | null;
  joinDate: string | null;
  balance: number | null;
  policyAccepted: boolean;
};

function toPerson(r: Row): Person {
  return {
    id: String(r.id),
    name: str(r, NAME_KEYS) ?? "Unnamed",
    title: str(r, ["job_title", "designation", "position"]),
    department: str(r, ["department", "team"]),
    code: str(r, ["employee_code", "employee_id", "staff_code", "employee_no"]),
    joinDate: str(r, JOIN_KEYS),
    balance: num(r, ["leave_balance", "annual_leave_balance", "leave_balance_days"]),
    policyAccepted: POLICY_KEYS.some((k) => Boolean(r[k])),
  };
}

type Leave = {
  id: string;
  personId: string;
  type: string;
  start: string;
  end: string;
  status: string;
};

function toLeave(r: Row, i: number): Leave | null {
  const start = str(r, ["start_date", "from_date"]);
  const end = str(r, ["end_date", "to_date"]) ?? start;
  const personId = str(r, PERSON_KEYS);
  if (!start || !end || !personId) return null;
  return {
    id: String(r.id ?? i),
    personId,
    type: str(r, ["leave_type", "type"]) ?? "Leave",
    start: start.slice(0, 10),
    end: end.slice(0, 10),
    status: str(r, ["status"]) ?? "pending",
  };
}

/* ------------------------------------------------------------------ */
/* Date helpers                                                        */
/* ------------------------------------------------------------------ */

function colomboDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${v.year}-${v.month}-${v.day}`;
}

function fmt(iso: string, opts: Intl.DateTimeFormatOptions) {
  return new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", opts);
}

function daysBetween(start: string, end: string) {
  const a = new Date(`${start}T00:00:00`).getTime();
  const b = new Date(`${end}T00:00:00`).getTime();
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1);
}

function initials(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0]?.toUpperCase())
      .join("") || "?"
  );
}

/* ------------------------------------------------------------------ */
/* UI building blocks                                                  */
/* ------------------------------------------------------------------ */

const tones = {
  blue: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  green: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  red: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  violet: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  amber: "bg-amber-500/15 text-amber-800 dark:text-amber-200",
} as const;

function StatCard({
  label,
  value,
  unit,
  badge,
  badgeTone,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  unit?: string;
  badge?: string;
  badgeTone?: "good" | "bad";
  icon: LucideIcon;
  tone: keyof typeof tones;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
      <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${tones[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          {label}
        </p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
          <span className="text-2xl font-semibold leading-none tracking-tight text-[var(--text-primary)]">
            {value}
          </span>
          {unit ? <span className="text-sm font-medium text-[var(--text-secondary)]">{unit}</span> : null}
          {badge ? (
            <span
              className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                badgeTone === "bad"
                  ? "bg-rose-500/15 text-rose-800 dark:text-rose-200"
                  : "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
              }`}
            >
              {badge}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Panel({
  title,
  href,
  hrefLabel = "View all",
  extra,
  children,
  className = "",
}: {
  title: string;
  href?: string;
  hrefLabel?: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`flex h-full flex-col rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm ${className}`}
    >
      <header className="mb-4 flex items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
        <h2 className="whitespace-nowrap text-sm font-semibold tracking-tight text-[var(--text-primary)]">
          {title}
        </h2>
        <div className="flex items-center gap-3 whitespace-nowrap">
          {extra}
          {href ? (
            <Link
              href={href}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-hover)]"
            >
              {hrefLabel}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
        </div>
      </header>
      <div className="flex flex-1 flex-col">{children}</div>
    </section>
  );
}

function QuickAction({
  href,
  label,
  icon: Icon,
  tint,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  tint: string;
}) {
  return (
    <Link
      href={href}
      className={`group flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-3 text-center transition-colors hover:border-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_10%,var(--bg-elevated))] ${tint}`}
    >
      <Icon className="h-5 w-5" />
      <span className="text-xs font-semibold leading-tight text-[var(--text-primary)]">{label}</span>
    </Link>
  );
}

/** Three-segment ring: present (green), leave (slate), absent (red). */
function AttendanceRing({
  present,
  leave,
  absent,
  total,
}: {
  present: number;
  leave: number;
  absent: number;
  total: number;
}) {
  const r = 70;
  const c = 2 * Math.PI * r;
  const seg = (n: number) => (total ? (n / total) * c : 0);
  const pLen = seg(present);
  const lLen = seg(leave);
  const aLen = seg(absent);
  const pct = total ? Math.round((present / total) * 100) : 0;

  const arc = (len: number, offset: number, color: string) =>
    len > 0 ? (
      <circle
        cx="90"
        cy="90"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="14"
        strokeDasharray={`${len} ${c - len}`}
        strokeDashoffset={-offset}
      />
    ) : null;

  return (
    <div className="relative h-40 w-40 shrink-0">
      <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="90" cy="90" r={r} fill="none" stroke="color-mix(in srgb, var(--border) 85%, transparent)" strokeWidth="14" />
        {arc(pLen, 0, "#34d399")}
        {arc(lLen, pLen, "#94a3b8")}
        {arc(aLen, pLen + lLen, "#fb7185")}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="text-3xl font-bold leading-none text-[var(--text-primary)]">{pct}%</p>
          <p className="mt-1 text-xs font-semibold text-[var(--text-secondary)]">Present</p>
        </div>
      </div>
    </div>
  );
}

function Todo({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 border-b border-[var(--border)] py-3 text-sm leading-snug text-[var(--text-primary)] first:pt-0 last:border-0">
      <span className="mt-[3px] h-3.5 w-3.5 shrink-0 rounded border border-slate-500" />
      <span>{children}</span>
    </li>
  );
}

function EmptyNote({ children }: { children: React.ReactNode }) {
  return <p className="text-sm leading-relaxed text-[var(--text-muted)]">{children}</p>;
}

function StatusPill({ status }: { status: string }) {
  const s = status.toLowerCase();
  const cls =
    s === "approved"
      ? "bg-emerald-100 text-emerald-800"
      : s === "rejected" || s === "cancelled"
        ? "bg-rose-100 text-rose-800"
        : "bg-amber-100 text-amber-900";
  return (
    <span
      className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold capitalize ${cls}`}
    >
      {s.replace(/_/g, " ")}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default async function HrDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ date?: string }>;
}) {
  const profile = await requireRole("hr_manager");
  const supabase = await createClient();

  const today = colomboDate();
  const sp = (await searchParams) ?? {};
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? (sp.date as string) : today;
  const yearStart = `${selected.slice(0, 4)}-01-01`;

  const { data: { user: authUser } } = await supabase.auth.getUser();
  const delegated = (await readDelegationStatusForRequest()).active;
  const user = delegated ? null : authUser;
  const effectiveUserId = profile.id;

  const [profilesRes, attendanceRes, dailyReportsRes, leaveRes, announcementsRes, companyEvents] =
    await Promise.all([
      supabase.from("profiles").select("*"),
      supabase.from("attendance").select("*").eq("work_date", selected),
      supabase
        .from("staff_daily_attendance")
        .select("eod_submitted_at")
        .eq("work_date", selected),
      supabase.from("leave_requests").select("*").limit(500),
      supabase.from("announcements").select("*").limit(20),
      listUpcomingEvents({ role: profile.role, includePastHours: 12, limit: 12 }),
    ]);

  const myAttendanceToday = ((attendanceRes.data ?? []) as Row[]).find(
    (r) => str(r, PERSON_KEYS) === effectiveUserId && selected === attendanceToday(),
  );

  /* ---- people ---- */
  const profileRows = (profilesRes.data ?? []) as Row[];
  const activeRows = profileRows.filter((r) => {
    const role = str(r, ["role"]);
    const status = str(r, ["employment_status", "status"]);
    return (
      (role === "staff" || role === "hr_manager") && (status === null || status === "active")
    );
  });
  const people = activeRows.map(toPerson);
  const total = people.length;

  const meRow = profileRows.find((r) => String(r.id) === effectiveUserId) ?? null;
  const me = meRow ? toPerson(meRow) : null;
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const myName =
    me?.name && me.name !== "Unnamed"
      ? me.name
      : ((meta.full_name as string | undefined) ?? user?.email?.split("@")[0] ?? "HR Manager");

  /* ---- attendance ---- */
  const checkedIn = new Set(
    ((attendanceRes.data ?? []) as Row[])
      .map((r) => str(r, PERSON_KEYS))
      .filter((v): v is string => Boolean(v)),
  );
  const dailyReports = (dailyReportsRes.data ?? []) as Row[];
  const reportsFiled = dailyReports.filter((r) => Boolean(r.eod_submitted_at)).length;

  /* ---- leave ---- */
  const leaves = ((leaveRes.data ?? []) as Row[])
    .map(toLeave)
    .filter((l): l is Leave => l !== null)
    .sort((a, b) => b.start.localeCompare(a.start));

  const onLeaveIds = new Set(
    leaves
      .filter((l) => l.status === "approved" && l.start <= selected && l.end >= selected)
      .map((l) => l.personId),
  );

  const present = people.filter((p) => checkedIn.has(p.id)).length;
  const onLeave = people.filter((p) => !checkedIn.has(p.id) && onLeaveIds.has(p.id)).length;
  const absent = Math.max(0, total - present - onLeave);
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);

  const balances = people.map((p) => p.balance).filter((b): b is number => b !== null);
  const avgBalance = balances.length
    ? Math.round(balances.reduce((s, b) => s + b, 0) / balances.length)
    : null;

  /* ---- to-dos (only shown when the data to compute them exists) ---- */
  const notCheckedIn = people.filter((p) => !checkedIn.has(p.id) && !onLeaveIds.has(p.id));
  const shownNames = notCheckedIn.slice(0, 4).map((p) => p.name);
  const moreCount = Math.max(0, notCheckedIn.length - shownNames.length);

  const policyTracked = hasAnyKey(activeRows, POLICY_KEYS);
  const notAcceptedPolicy = policyTracked ? people.filter((p) => !p.policyAccepted).length : 0;

  const joinTracked = hasAnyKey(activeRows, JOIN_KEYS);
  const noJoinDate = joinTracked ? people.filter((p) => !p.joinDate).length : 0;

  /* ---- my leave ---- */
  const myLeaves = leaves.filter((l) => l.personId === effectiveUserId);
  const myTaken = myLeaves
    .filter((l) => l.status === "approved" && l.start >= yearStart)
    .reduce((s, l) => s + daysBetween(l.start, l.end), 0);
  const myPending = myLeaves
    .filter((l) => l.status.startsWith("pending"))
    .reduce((s, l) => s + daysBetween(l.start, l.end), 0);
  const myBalance = me?.balance ?? null;

  const nameById = new Map(people.map((p) => [p.id, p.name]));
  const awaitingHr = leaves.filter((l) => l.status === "pending_hr").length;
  const recentLeaves = leaves.slice(0, 5);

  /* ---- optional tables: errors are ignored, empty states are shown ---- */
  const announcements = announcementsRes.error
    ? []
    : ((announcementsRes.data ?? []) as Row[])
        .sort((a, b) =>
          String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")),
        )
        .slice(0, 3);

  const events = companyEvents.ok
    ? companyEvents.events.slice(0, 4).map((e) => ({
        id: e.id,
        title: e.title,
        date: e.starts_at.slice(0, 10),
        imageUrl: e.image_url,
      }))
    : [];

  const coreFailed = Boolean(profilesRes.error || attendanceRes.error || dailyReportsRes.error);

  return (
    <div className="space-y-6 text-[var(--text-primary)]">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] px-5 py-4 shadow-sm">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
            HR Workspace
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
            Overview
          </h1>
          <p className="mt-1 max-w-xl text-sm text-[var(--text-secondary)]">
            People, attendance, leave and operations - clear view for today.
          </p>
        </div>

        <HrDateFilter selected={selected} today={today} />
      </div>

      {selected === today ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] px-5 py-3.5 shadow-sm">
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">My attendance</p>
            <p className="text-xs text-[var(--text-secondary)]">
              {myAttendanceToday
                ? `Checked in · ${new Date(String(myAttendanceToday.check_in_at)).toLocaleTimeString("en-LK", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit" })}`
                : "Not checked in yet"}
            </p>
          </div>
          <div>
            {!myAttendanceToday ? (
              <CheckInControl />
            ) : myAttendanceToday.check_out_at ? (
              <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-300">Checked out</p>
            ) : (
              <CheckOutControl id={String(myAttendanceToday.id)} />
            )}
          </div>
        </section>
      ) : null}

      {coreFailed ? (
        <p
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950"
        >
          Some dashboard data could not be loaded
          {profilesRes.error ? ` (profiles: ${profilesRes.error.message})` : ""}
          {attendanceRes.error ? ` (attendance: ${attendanceRes.error.message})` : ""}
          {dailyReportsRes.error ? ` (daily reports: ${dailyReportsRes.error.message})` : ""}. Figures
          may be incomplete.
        </p>
      ) : null}

      {/* Stat cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <StatCard label="Total employees" value={total} icon={UsersRound} tone="blue" />
        <StatCard
          label="Present today"
          value={present}
          badge={`${pct(present)}%`}
          badgeTone="good"
          icon={CircleCheck}
          tone="green"
        />
        <StatCard
          label="Absent today"
          value={absent}
          badge={`${pct(absent)}%`}
          badgeTone={absent > 0 ? "bad" : "good"}
          icon={UserMinus}
          tone="red"
        />
        <StatCard label="On leave" value={onLeave} icon={CalendarCheck} tone="violet" />
        <Link href="/hr/daily-work-reports" className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
          <StatCard
            label="Reports filed"
            value={reportsFiled}
            badge={`of ${dailyReports.length}`}
            icon={FileText}
            tone="blue"
          />
        </Link>
        <StatCard
          label="Avg. leave balance"
          value={avgBalance ?? "-"}
          unit={avgBalance !== null ? "days" : undefined}
          icon={Clock3}
          tone="amber"
        />
      </div>

      {/* Row 2 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-[1.25fr_1fr_0.9fr]">
        <Panel title="Today's attendance" href="/hr/attendance" hrefLabel="View details">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
            <AttendanceRing present={present} leave={onLeave} absent={absent} total={total} />
            <ul className="min-w-[150px] flex-1 space-y-3 text-sm">
              {[
                { label: "Present", n: present, dot: "bg-emerald-500" },
                { label: "Absent", n: absent, dot: "bg-rose-500" },
                { label: "Leave", n: onLeave, dot: "bg-slate-400" },
              ].map((r) => (
                <li key={r.label} className="flex items-center justify-between">
                  <span className="flex items-center gap-2.5 text-[var(--text-secondary)]">
                    <span className={`h-2.5 w-2.5 rounded-full ${r.dot}`} />
                    {r.label}
                  </span>
                  <span className="font-semibold text-[var(--text-primary)]">{r.n}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-auto pt-5 text-xs text-[var(--text-muted)]">
            Counted absent if not checked in by 09:05.
          </p>
        </Panel>

        <Panel title="Quick actions">
          <div className="grid grid-cols-3 gap-2.5">
            <QuickAction href="/hr/leads/new" label="Add Lead" icon={UsersRound} tint="text-sky-600 dark:text-sky-300" />
            <QuickAction href="/hr/leave/new" label="Apply for Leave" icon={CalendarPlus} tint="text-blue-600 dark:text-blue-300" />
            <QuickAction href="/hr/leave" label="Leave Calendar" icon={CalendarDays} tint="text-indigo-600 dark:text-indigo-300" />
            <QuickAction href="/hr/daily-operations" label="Daily Ops" icon={ClipboardList} tint="text-emerald-600 dark:text-emerald-300" />
            <QuickAction href="/hr/attendance" label="Check-in" icon={CircleCheck} tint="text-amber-700 dark:text-amber-200" />
            <QuickAction href="/hr/policies" label="HR Policies" icon={BookOpen} tint="text-sky-600 dark:text-sky-300" />
          </div>
        </Panel>

        <Panel title="My summary" href="/hr/profile" hrefLabel="View profile" className="lg:col-span-2 2xl:col-span-1">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-blue-500 text-sm font-semibold text-white">
              {initials(myName)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold text-[var(--text-primary)]">{myName}</p>
              <p className="truncate text-xs text-[var(--text-muted)]">{me?.title ?? "HR Manager"}</p>
            </div>
          </div>
          <dl className="mt-5 divide-y divide-[var(--border)] text-sm">
            {[
              ["Employee ID", me?.code ?? "-"],
              ["Department", me?.department ?? "-"],
              [
                "Join date",
                me?.joinDate
                  ? fmt(me.joinDate, { day: "numeric", month: "short", year: "numeric" })
                  : "-",
              ],
              ["Leave balance", myBalance !== null ? `${myBalance} days` : "-"],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0">
                <dt className="text-[var(--text-muted)]">{k}</dt>
                <dd className="font-medium text-[var(--text-primary)]">{v}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>

      {/* Row 3 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        <Panel title="My leave" href="/hr/leave">
          <div className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-indigo-100 text-indigo-700">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-[var(--text-muted)]">Leave balance</p>
              <p className="text-xl font-semibold leading-tight text-[var(--text-primary)]">
                {myBalance !== null ? `${myBalance} days` : "-"}
              </p>
            </div>
          </div>
          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-[var(--text-muted)]">Taken (YTD)</dt>
              <dd className="font-medium text-[var(--text-primary)]">{myTaken} days</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[var(--text-muted)]">Pending</dt>
              <dd className="font-medium text-[var(--text-primary)]">{myPending} days</dd>
            </div>
          </dl>
          <Link
            href="/hr/leave/new"
            className="mt-auto block rounded-lg bg-sky-500 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-sky-600"
          >
            Apply for leave
          </Link>
        </Panel>

        <Panel title="Team check-ins" href="/hr/attendance" hrefLabel="Attendance">
          {notCheckedIn.length === 0 && notAcceptedPolicy === 0 && noJoinDate === 0 ? (
            <EmptyNote>You&apos;re all caught up.</EmptyNote>
          ) : (
            <ul>
              {notCheckedIn.length > 0 && (
                <Todo>
                  <span className="font-medium text-[var(--text-primary)]">{notCheckedIn.length} pending:</span>{" "}
                  {shownNames.join(", ")}
                  {moreCount > 0 ? ` +${moreCount}` : ""}
                </Todo>
              )}
              {notAcceptedPolicy > 0 && (
                <Todo>{notAcceptedPolicy} staff pending policy acceptance</Todo>
              )}
              {noJoinDate > 0 && <Todo>{noJoinDate} staff missing join date</Todo>}
            </ul>
          )}
        </Panel>

        <Panel
          title="HR announcements"
          href="/hr/performance"
          hrefLabel="Staff Follow-Ups"
          extra={
            <Link
              href="/hr/performance"
              className="text-xs font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-hover)]"
            >
              Open →
            </Link>
          }
          className="lg:col-span-2 2xl:col-span-1"
        >
          {announcements.length === 0 ? (
            <EmptyNote>No announcements yet. Open Staff Follow-Ups to manage employee follow-ups.</EmptyNote>
          ) : (
            <ul className="space-y-2.5">
              {announcements.map((a) => (
                <li
                  key={String(a.id)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3"
                >
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    {str(a, ["title", "subject"]) ?? "Announcement"}
                  </p>
                  {str(a, ["body", "content", "message"]) ? (
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--text-muted)]">
                      {str(a, ["body", "content", "message"])}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* Row 4 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Company events" href="/hr/events" hrefLabel="View events">
          {events.length === 0 ? (
            <EmptyNote>No upcoming company events yet.</EmptyNote>
          ) : (
            <ul className="space-y-2.5">
              {events.map((e) => (
                <li
                  key={e.id}
                  className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5"
                >
                  {e.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={e.imageUrl}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300">
                      <CalendarDays className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">{e.title}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {fmt(e.date, { day: "numeric", month: "short", year: "numeric" })}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Recent leave requests"
          href="/hr/leave"
          extra={
            awaitingHr > 0 ? (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                {awaitingHr} awaiting HR
              </span>
            ) : null
          }
        >
          {recentLeaves.length === 0 ? (
            <EmptyNote>No leave requests yet.</EmptyNote>
          ) : (
            <ul className="space-y-2.5">
              {recentLeaves.map((l) => {
                const name = nameById.get(l.personId) ?? "Unknown";
                return (
                  <li
                    key={l.id}
                    className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5"
                  >
                    <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-indigo-100 text-[11px] font-semibold text-indigo-800">
                      {initials(name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[var(--text-primary)]">{name}</p>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {l.type} · {fmt(l.start, { day: "numeric", month: "short" })} -{" "}
                        {fmt(l.end, { day: "numeric", month: "short" })}
                      </p>
                    </div>
                    <StatusPill status={l.status} />
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
