import Link from "next/link";
import { connection } from "next/server";
import {
  Bell,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileClock,
  ListTodo,
  Sunrise,
  UserRound,
} from "lucide-react";
import { CheckInControl, CheckOutControl } from "@/components/attendance/attendance-controls";
import { ColomboDateTime } from "@/components/dashboard/colombo-datetime";
import { colomboClock, colomboDate, getTodayAttendance } from "@/lib/attendance/today";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { listUpcomingEvents } from "@/lib/events/queries";
import { getPositionDefinition, getPositionLabel } from "@/lib/positions/catalog";
import { isMissingClearedAt } from "@/lib/notifications/query";
import { commonModulePaths } from "@/lib/positions/paths";
import { createClient } from "@/lib/supabase/server";

/** Server-render clock helper (kept outside the component body). */
function nowMs() {
  return Date.now();
}

const card = "rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm";

async function loadOverviewNotifications(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
) {
  const load = (hideCleared: boolean) => {
    let query = supabase
      .from("notifications")
      .select("id, title, body, read_at, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(5);
    if (hideCleared) query = query.is("cleared_at", null);
    return query;
  };
  const filtered = await load(true);
  if (!filtered.error || !isMissingClearedAt(filtered.error)) return filtered;
  return load(false);
}
function hoursBetween(from: string, to: string | null) {
  const end = to ? new Date(to).getTime() : Date.now();
  const hours = Math.max(0, (end - new Date(from).getTime()) / 3_600_000);
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function shortDate(iso: string) {
  return new Date(iso).toLocaleString("en-LK", {
    timeZone: "Asia/Colombo",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

async function loadManagerName(managerId: string | null): Promise<string | null> {
  if (!managerId) return null;
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("profiles")
      .select("first_name, last_name")
      .eq("id", managerId)
      .maybeSingle();
    if (!data) return null;
    return [data.first_name, data.last_name].filter(Boolean).join(" ") || null;
  } catch {
    return null;
  }
}

/**
 * Common employee block shown at the top of every position dashboard (shared implementation).
 * Shows only the signed-in employee's own data (RLS-scoped).
 */
export async function EmployeeOverview({ profile }: { profile: AuthenticatedProfile }) {
  await connection();
  const supabase = await createClient();
  const paths = commonModulePaths(profile);
  const today = colomboDate();
  const dayStart = new Date(`${today}T00:00:00+05:30`).toISOString();
  const dayEnd = new Date(new Date(dayStart).getTime() + 86_400_000).toISOString();
  const definition = getPositionDefinition(profile.positionCode);

  const openTaskCount = () =>
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("assigned_to", profile.id)
      .not("status", "in", '("completed","cancelled")');

  const [own, attendance, daily, openTasks, recentTasks, openCount, todayCount, overdueCount, doneCount, notifications, events, weekAttendance] = await Promise.all([
    supabase.from("profiles").select("department, manager_id").eq("id", profile.id).maybeSingle(),
    getTodayAttendance(supabase, profile.id),
    supabase
      .from("staff_daily_attendance")
      .select("work_mode, focus, eod_status")
      .eq("user_id", profile.id)
      .eq("work_date", today)
      .maybeSingle(),
    supabase
      .from("tasks")
      .select("id, title, status, priority, due_at, updated_at")
      .eq("assigned_to", profile.id)
      .not("status", "in", '("completed","cancelled")')
      .order("due_at", { ascending: true, nullsFirst: false })
      .limit(8),
    supabase
      .from("tasks")
      .select("id, title, status, updated_at")
      .eq("assigned_to", profile.id)
      .order("updated_at", { ascending: false })
      .limit(3),
    openTaskCount(),
    openTaskCount().gte("due_at", dayStart).lt("due_at", dayEnd),
    openTaskCount().lt("due_at", dayStart),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("assigned_to", profile.id)
      .eq("status", "completed")
      .gte("updated_at", dayStart),
    loadOverviewNotifications(supabase, profile.id),
    listUpcomingEvents({ role: profile.role, includePastHours: 12, limit: 3, withImages: false }),
    supabase
      .from("attendance")
      .select("work_date, check_in_at, check_out_at")
      .eq("employee_id", profile.id)
      .gte("work_date", new Date(nowMs() - 6 * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" }))
      .order("work_date", { ascending: false }),
  ]);

  const managerName = await loadManagerName(own.data?.manager_id ? String(own.data.manager_id) : null);
  const reportingTo =
    managerName ??
    (definition?.reportsTo ? getPositionLabel(definition.reportsTo) : "Founder & CEO");
  const department = own.data?.department ? String(own.data.department) : (definition?.department ?? "-");

  const openRows = openTasks.data ?? [];
  const todays = openRows.filter(
    (t) => t.due_at && String(t.due_at) >= dayStart && String(t.due_at) < dayEnd,
  );
  const overdue = openRows.filter((t) => t.due_at && String(t.due_at) < dayStart);
  const todayTotal = todayCount.error ? todays.length : (todayCount.count ?? 0);
  const openTotal = openCount.error ? openRows.length : (openCount.count ?? 0);
  const overdueTotal = overdueCount.error ? overdue.length : (overdueCount.count ?? 0);
  const pending = Math.max(0, openTotal - todayTotal);
  const completedToday = doneCount.error ? 0 : (doneCount.count ?? 0);
  const focusList = [...overdue, ...todays, ...openRows.filter((t) => !todays.includes(t) && !overdue.includes(t))].slice(0, 5);
  const recentRows = recentTasks.data ?? [];

  const eodStatus = daily.data?.eod_status ? String(daily.data.eod_status) : null;
  const eodSubmitted = eodStatus && ["submitted", "under_review", "reviewed"].includes(eodStatus);
  const weekDays = (weekAttendance.data ?? []).length;
  const weekWorked = (weekAttendance.data ?? [])
    .filter((r) => r.check_in_at)
    .reduce((sum, r) => {
      const end = r.check_out_at ? new Date(String(r.check_out_at)).getTime() : r.work_date === today ? nowMs() : null;
      return end ? sum + Math.max(0, end - new Date(String(r.check_in_at)).getTime()) : sum;
    }, 0);

  const canAttend = profile.role === "staff" || profile.role === "hr_manager";
  const unreadCount = (notifications.data ?? []).filter((n) => !n.read_at).length;

  return (
    <section aria-label="My workday" className="space-y-4">
      <div className={`${card} flex flex-wrap items-center gap-4`}>
        <span className="flex size-12 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--accent)_18%,var(--bg-elevated))] text-[var(--accent)]">
          <UserRound className="size-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold">{profile.fullName}</h2>
          <p className="truncate text-sm text-[var(--text-secondary)]">
            {profile.jobTitle || getPositionLabel(profile.positionCode)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {department} · Reports to {reportingTo}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5">
            <CalendarDays className="size-3.5 text-[var(--accent)]" aria-hidden />
            <ColomboDateTime />
          </span>
          <span className="rounded-full border border-[var(--border)] px-3 py-1.5 text-[var(--text-muted)]">
            Asia/Colombo
          </span>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <article className={card}>
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <Clock3 className="size-4 text-[var(--accent)]" aria-hidden /> Attendance
            </h3>
            <Link href={paths.attendance} className="text-xs font-semibold text-[var(--accent)] hover:underline">
              History
            </Link>
          </div>
          {attendance.loadFailed ? (
            <p role="alert" className="mt-3 text-sm text-amber-800 dark:text-amber-200">
              Attendance could not be loaded.
            </p>
          ) : (
            <>
              <p className="mt-3 text-sm font-semibold">
                {attendance.state === "not_checked_in"
                  ? "Not checked in"
                  : attendance.state === "checked_in"
                    ? `Checked in at ${colomboClock(attendance.checkInAt!)}`
                    : `Checked out at ${colomboClock(attendance.checkOutAt!)}`}
              </p>
              {attendance.checkInAt ? (
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Working time today: {hoursBetween(attendance.checkInAt, attendance.checkOutAt)}
                </p>
              ) : null}
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Last 7 days: {weekDays} day{weekDays === 1 ? "" : "s"} ·{" "}
                {Math.floor(weekWorked / 3_600_000)}h {String(Math.round((weekWorked % 3_600_000) / 60_000)).padStart(2, "0")}m
              </p>
              {canAttend ? (
                <div className="mt-4">
                  {attendance.state === "not_checked_in" ? (
                    profile.role !== "admin" ? (
                      // Every position checks in on the Attendance page (location, mood, focus, then build the to-do list).
                      <Link
                        href={paths.attendance}
                        className="inline-flex h-10 items-center justify-center rounded-xl bg-sky-600 px-5 text-sm font-bold text-white hover:bg-sky-500"
                      >
                        Check in
                      </Link>
                    ) : (
                      <CheckInControl />
                    )
                  ) : attendance.state === "checked_in" && attendance.id ? (
                    <CheckOutControl id={attendance.id} reportPending={!eodSubmitted} />
                  ) : (
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Day complete.</p>
                  )}
                </div>
              ) : null}
            </>
          )}
        </article>

        <article className={card}>
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <ListTodo className="size-4 text-[var(--accent)]" aria-hidden /> Tasks
            </h3>
            <Link href={paths.tasks} className="text-xs font-semibold text-[var(--accent)] hover:underline">
              Open board
            </Link>
          </div>
          <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
            {[
              ["Today", todayTotal],
              ["Pending", pending],
              ["Overdue", overdueTotal],
              ["Done today", completedToday],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl bg-[var(--bg-elevated)] px-1 py-2">
                <dd className="text-xl font-bold tabular-nums">{value}</dd>
                <dt className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">{label}</dt>
              </div>
            ))}
          </dl>
          <ul className="mt-3 space-y-1.5 text-sm">
            {openTasks.error ? <li className="text-amber-800 dark:text-amber-200">Tasks could not be loaded.</li> : null}
            {focusList.length === 0 && !openTasks.error ? (
              <li className="text-[var(--text-muted)]">No open tasks assigned to you.</li>
            ) : null}
            {focusList.map((t) => (
              <li key={String(t.id)} className="flex items-center justify-between gap-2">
                <span className="truncate">{String(t.title)}</span>
                <span className="shrink-0 text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                  {String(t.status).replace("_", " ")}
                </span>
              </li>
            ))}
          </ul>
        </article>

        <article className={card}>
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <Sunrise className="size-4 text-[var(--accent)]" aria-hidden /> Daily workflow
          </h3>
          <ul className="mt-3 space-y-3 text-sm">
            <li className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 font-semibold">
                  <FileClock className="size-3.5" aria-hidden /> EOD report
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {eodSubmitted ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="size-3" aria-hidden /> Submitted ({eodStatus?.replace("_", " ")})
                    </span>
                  ) : eodStatus ? (
                    "Draft saved, not submitted"
                  ) : (
                    "Not started"
                  )}
                  {" · submitting does not check you out"}
                </p>
              </div>
              <Link href={paths.eod} className="shrink-0 text-xs font-semibold text-[var(--accent)] hover:underline">
                {eodSubmitted ? "View" : "Write"}
              </Link>
            </li>
            <li className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 font-semibold">
                  <CalendarClock className="size-3.5" aria-hidden /> Follow-ups
                </p>
                <p className="text-xs text-[var(--text-muted)]">Scheduled calls and reminders</p>
              </div>
              <Link href={paths.followups} className="shrink-0 text-xs font-semibold text-[var(--accent)] hover:underline">
                Open
              </Link>
            </li>
          </ul>
        </article>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <article className={card}>
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <Bell className="size-4 text-[var(--accent)]" aria-hidden /> Notifications
              {unreadCount > 0 ? (
                <span className="rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">{unreadCount}</span>
              ) : null}
            </h3>
            <Link href={paths.notifications} className="text-xs font-semibold text-[var(--accent)] hover:underline">
              View all
            </Link>
          </div>
          <ul className="mt-3 space-y-2 text-sm">
            {(notifications.data ?? []).length === 0 ? (
              <li className="text-[var(--text-muted)]">You are all caught up.</li>
            ) : null}
            {(notifications.data ?? []).map((n) => (
              <li key={String(n.id)} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={`truncate ${n.read_at ? "" : "font-semibold"}`}>{String(n.title)}</p>
                  <p className="truncate text-xs text-[var(--text-muted)]">{String(n.body)}</p>
                </div>
                <time className="shrink-0 text-[10px] text-[var(--text-muted)]">{shortDate(String(n.created_at))}</time>
              </li>
            ))}
          </ul>
        </article>

        <article className={card}>
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <CalendarDays className="size-4 text-[var(--accent)]" aria-hidden /> Announcements &amp; events
            </h3>
            <span className="flex items-center gap-3">
              <Link href={paths.training} className="text-xs font-semibold text-[var(--accent)] hover:underline">
                Training
              </Link>
              <Link href={paths.events} className="text-xs font-semibold text-[var(--accent)] hover:underline">
                All events
              </Link>
            </span>
          </div>
          <ul className="mt-3 space-y-2 text-sm">
            {events.ok && events.events.length === 0 ? (
              <li className="text-[var(--text-muted)]">No upcoming company announcements.</li>
            ) : null}
            {!events.ok ? <li className="text-[var(--text-muted)]">Events are not available yet.</li> : null}
            {events.ok
              ? events.events.map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{e.title}</p>
                      {e.location ? <p className="truncate text-xs text-[var(--text-muted)]">{e.location}</p> : null}
                    </div>
                    <time className="shrink-0 text-[10px] text-[var(--text-muted)]">{shortDate(e.starts_at)}</time>
                  </li>
                ))
              : null}
          </ul>
          <h4 className="mt-4 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Recent activity</h4>
          <ul className="mt-2 space-y-1 text-xs text-[var(--text-secondary)]">
            {recentRows.map((t) => (
              <li key={String(t.id)} className="flex justify-between gap-2">
                <span className="truncate">
                  Task “{String(t.title)}” · {String(t.status).replace("_", " ")}
                </span>
                <time className="shrink-0 text-[var(--text-muted)]">{shortDate(String(t.updated_at))}</time>
              </li>
            ))}
            {recentRows.length === 0 ? <li className="text-[var(--text-muted)]">No recent activity.</li> : null}
          </ul>
        </article>
      </div>
    </section>
  );
}
