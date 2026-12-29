// src/components/activity/staff-monitoring.tsx
// Admin "Staff Activity" page. Layout follows the approved Staff Monitoring reference;
// every figure is read from existing tables. Fields the schema does not record
// (device, battery, network, photos, GPS) are shown as "Not collected", never invented.
import type { ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  Globe,
  MapPin,
  MessageSquare,
  Monitor,
  MonitorSmartphone,
  Search,
  ShieldCheck,
  UserX,
  Users,
} from "lucide-react";
import { StaffActivityCenter } from "@/components/activity/staff-activity-center";
import { redirect } from "next/navigation";
import { DeviceBoard, HistoryBoard, MonitoringSetup, PortalActivity, ScreenBoard, currentActivity, liveBlock, liveState } from "@/components/monitoring/admin-monitoring";
import { AutoRefresh } from "@/components/monitoring/admin-controls";
import { loadMonitoringOverview } from "@/lib/monitoring/admin";
import { durationLabel, monitoringPersonPath } from "@/lib/monitoring/policy";
import { ScreenshotImpersonationPanel } from "@/components/activity/screenshot-impersonation-panel";
import { AutoSubmitForm } from "@/components/activity/auto-submit-form";
import {
  MODE_LABELS,
  PRESENCE_LABELS,
  loadStaffMonitoring,
  type MonitorStaff,
  type MonitorStatus,
  type MonitoringData,
} from "@/lib/staff-monitoring";
import { clock, dayKey, isValidDate } from "@/lib/staff-activity";

type Params = Record<string, string | string[] | undefined>;
const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const TABS = [
  { id: "live", label: "Live View" },
  { id: "screenshots", label: "Staff Screens" },
  { id: "activity", label: "Activity" },
  { id: "history", label: "History" },
  { id: "attendance", label: "Attendance" },
  { id: "location", label: "Location History" },
  { id: "device", label: "Devices & Apps" },
  { id: "reports", label: "Reports" },
  { id: "monitoring", label: "Monitoring Setup" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const STATUS_FILTERS = [
  { value: "all", label: "All Status" },
  { value: "present", label: "Present (Office)" },
  { value: "remote", label: "Remote" },
  { value: "field", label: "On Field" },
  { value: "late", label: "Late" },
  { value: "absent", label: "Absent" },
] as const;

const card = "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60";
const muted = "text-slate-500 dark:text-slate-400";
const strong = "text-slate-900 dark:text-slate-100";

const nowMs = () => Date.now();

const AVATAR_TONES = [
  "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
  "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300",
  "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
  "bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300",
];
const toneFor = (id: string) => AVATAR_TONES[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR_TONES.length];

function Avatar({ s, size = "h-9 w-9 text-xs" }: { s: MonitorStaff; size?: string }) {
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full font-bold ${size} ${toneFor(s.id)}`} aria-hidden>
      {s.initials}
    </span>
  );
}

const STATUS_STYLE: Record<MonitorStatus | "late", { label: string; cls: string }> = {
  present: { label: "Present", cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  remote: { label: "Remote", cls: "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300" },
  field: { label: "On Field", cls: "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" },
  absent: { label: "Absent", cls: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" },
  late: { label: "Late", cls: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" },
};

function StatusBadge({ s }: { s: MonitorStaff }) {
  const key = s.isLate ? "late" : s.status;
  const { label, cls } = STATUS_STYLE[key];
  return <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{label}</span>;
}

function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: ReactNode;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`${card} p-5 ${className}`}>
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className={`text-sm font-bold ${strong}`}>{title}</h3>
          {subtitle ? <p className={`mt-0.5 text-xs ${muted}`}>{subtitle}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function Kpi({
  label,
  value,
  total,
  tone,
  icon,
}: {
  label: string;
  value: number;
  total: number;
  tone: "blue" | "green" | "sky" | "violet" | "rose" | "amber";
  icon: ReactNode;
}) {
  const tile = {
    blue: "bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300",
    green: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
    sky: "bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300",
    violet: "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300",
    rose: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300",
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
  }[tone];
  const dot = {
    blue: "bg-sky-500",
    green: "bg-emerald-500",
    sky: "bg-blue-500",
    violet: "bg-violet-500",
    rose: "bg-rose-500",
    amber: "bg-amber-500",
  }[tone];
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div className={`${card} flex items-center gap-3 p-4`}>
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tile}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-xs font-medium ${muted}`}>{label}</p>
        <div className="mt-0.5 flex items-baseline justify-between gap-2">
          <p className={`flex items-center gap-1.5 text-2xl font-bold tabular-nums ${strong}`}>
            {value}
            {label !== "Total Staff" ? <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden /> : null}
          </p>
          {label !== "Total Staff" ? <span className={`text-[11px] font-semibold tabular-nums ${muted}`}>{pct}%</span> : null}
        </div>
      </div>
    </div>
  );
}

function InfoCell({ icon, label, value, note }: { icon: ReactNode; label: string; value: string; note?: boolean }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className={`mt-0.5 shrink-0 ${muted}`}>{icon}</span>
      <div className="min-w-0">
        <p className={`text-[11px] ${muted}`}>{label}</p>
        <p className={`truncate text-sm font-semibold ${note ? "font-normal italic text-slate-400 dark:text-slate-500" : strong}`}>{value}</p>
      </div>
    </div>
  );
}

function hoursWorked(s: MonitorStaff) {
  if (!s.checkInAt) return null;
  const end = s.checkOutAt ? new Date(s.checkOutAt).getTime() : nowMs();
  const mins = Math.max(0, Math.round((end - new Date(s.checkInAt).getTime()) / 60000));
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m${s.checkOutAt ? "" : " so far"}`;
}

function ProgressRow({ icon, label, value, total, tone }: { icon: ReactNode; label: string; value: number; total: number; tone: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
      <div className="flex items-center gap-3">
        <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${tone}`}>{icon}</span>
        <div className="min-w-0 flex-1">
          <p className={`truncate text-xs ${muted}`}>{label}</p>
          <p className={`text-lg font-bold tabular-nums ${strong}`}>
            {value} / {total}
            <span className={`ml-2 text-[11px] font-semibold ${muted}`}>{pct}%</span>
          </p>
        </div>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export async function StaffMonitoring({ searchParams = {} }: { searchParams?: Params }) {
  const today = dayKey(new Date());
  const rawDate = pick(searchParams.date);
  const date = isValidDate(rawDate) ? rawDate : today;
  const rawTab = pick(searchParams.tab) === "apps" ? "activity" : pick(searchParams.tab);
  const tab: TabId = TABS.some((t) => t.id === rawTab) ? (rawTab as TabId) : "live";
  const impersonationNotice = pick(searchParams.impersonation);
  const q = (pick(searchParams.q) ?? "").trim().slice(0, 80);
  const rawStatus = pick(searchParams.status);
  const status = STATUS_FILTERS.some((f) => f.value === rawStatus) ? (rawStatus as string) : "all";
  const panel = pick(searchParams.panel) === "summary" ? "summary" : "info";

  const [data, overview]: [MonitoringData, Awaited<ReturnType<typeof loadMonitoringOverview>>] = await Promise.all([loadStaffMonitoring(date), loadMonitoringOverview(date)]);
  const { counts } = data;

  const href = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const base: Record<string, string | undefined> = {
      date: date === today ? undefined : date,
      tab: tab === "live" ? undefined : tab,
      q: q || undefined,
      status: status === "all" ? undefined : status,
      staff: pick(searchParams.staff),
      panel: panel === "info" ? undefined : panel,
      ...over,
    };
    for (const [k, v] of Object.entries(base)) if (v) p.set(k, v);
    const qs = p.toString();
    return qs ? `?${qs}` : "?";
  };

  const needle = q.toLowerCase();
  const filtered = data.staff.filter((s) => {
    if (needle && !`${s.name} ${s.position} ${s.department ?? ""}`.toLowerCase().includes(needle)) return false;
    if (status === "late") return s.isLate;
    if (status !== "all") return s.status === status;
    return true;
  });

  const requested = pick(searchParams.staff);
  const selected =
    data.staff.find((s) => s.id === requested) ??
    filtered.find((s) => s.status !== "absent") ??
    filtered[0] ??
    data.staff[0] ??
    null;

  if ((tab === "activity" || tab === "screenshots") && requested && data.staff.some((s) => s.id === requested)) {
    redirect(monitoringPersonPath(requested, date === today ? undefined : date));
  }
  const monitor = { overview, staff: data.staff, date, today, href };
  const tracked = selected ? overview?.summaries.get(selected.id) : undefined;
  const device = selected ? overview?.devices.find((item) => item.userId === selected.id) : undefined;
  const none = overview ? "No data yet" : "Not collected";
  const liveNow = date === today ? liveState(tracked) : null;
  const canWatch = Boolean(overview && selected && !liveBlock(overview, selected, date === today));

  const dateLabel = new Date(`${date}T12:00:00+05:30`).toLocaleDateString("en-GB", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  type Event = { at: string; staff: MonitorStaff; text: string; dot: string };
  const events: Event[] = data.staff
    .flatMap<Event>((s) => {
      const list: Event[] = [];
      if (s.checkInAt) {
        const where = s.isLate ? "Late" : s.status === "remote" ? "Remote" : s.status === "field" ? "On Field" : "Office";
        list.push({
          at: s.checkInAt,
          staff: s,
          text: `checked in (${where})`,
          dot: s.isLate ? "bg-amber-500" : s.status === "field" ? "bg-violet-500" : s.status === "remote" ? "bg-sky-500" : "bg-emerald-500",
        });
      }
      if (s.reportSubmittedAt) list.push({ at: s.reportSubmittedAt, staff: s, text: "submitted end-of-day report", dot: "bg-sky-500" });
      if (s.checkOutAt) list.push({ at: s.checkOutAt, staff: s, text: "checked out", dot: "bg-slate-400" });
      return list;
    })
    .sort((a, b) => b.at.localeCompare(a.at));

  const checkedInSorted = data.staff
    .filter((s) => s.checkInAt)
    .sort((a, b) => String(b.checkInAt).localeCompare(String(a.checkInAt)));

  const alerts = [
    ...data.staff
      .filter((s) => s.isLate && s.checkInAt)
      .map((s) => ({
        key: `late-${s.id}`,
        at: s.checkInAt as string,
        title: "Late Check-in",
        text: `${s.name} checked in at ${clock(s.checkInAt)}`,
        tone: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
        icon: <Clock className="h-4 w-4" aria-hidden />,
      })),
    ...data.staff
      .filter((s) => s.status === "field" && s.checkInAt)
      .map((s) => ({
        key: `field-${s.id}`,
        at: s.checkInAt as string,
        title: "On Field",
        text: `${s.name} is on a ${PRESENCE_LABELS[s.presence ?? ""]?.toLowerCase() ?? "field visit"}`,
        tone: "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300",
        icon: <MapPin className="h-4 w-4" aria-hidden />,
      })),
    ...data.staff
      .filter((s) => s.checkOutAt && !(s.reportSubmittedAt || ["submitted", "reviewed", "approved", "under_review"].includes(s.reportStatus ?? "")))
      .map((s) => ({
        key: `eod-${s.id}`,
        at: s.checkOutAt as string,
        title: "Report missing",
        text: `${s.name} checked out without an end-of-day report`,
        tone: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300",
        icon: <AlertTriangle className="h-4 w-4" aria-hidden />,
      })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const absentStaff = data.staff.filter((s) => s.status === "absent");

  return (
    <div className="@container space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Staff &amp; HR</p>
          <h2 className="mt-1 text-3xl font-bold tracking-tight text-[var(--text-primary)]">Staff Monitoring</h2>
          <p className="mt-1.5 max-w-xl text-sm text-[var(--text-muted)]">
            Ensure accountability, safety and productivity with attendance and activity monitoring.
          </p>
        </div>
        <div className="flex flex-wrap items-stretch gap-3">
          <AutoSubmitForm hidden={{ tab: tab === "live" ? undefined : tab, q: q || undefined, status: status === "all" ? undefined : status }} className={`${card} flex items-center gap-2 px-4 py-2.5`}>
            <CalendarDays className={`h-4 w-4 ${muted}`} aria-hidden />
            <label className="sr-only" htmlFor="monitor-date">Date</label>
            <input
              id="monitor-date"
              type="date"
              name="date"
              defaultValue={date}
              max={today}
              className={`bg-transparent text-sm font-semibold focus:outline-none ${strong}`}
            />
          </AutoSubmitForm>
          <div
            className={`flex items-center gap-3 rounded-2xl border px-4 py-2.5 ${
              data.loadFailed
                ? "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"
                : "border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10"
            }`}
          >
            <ShieldCheck className={`h-6 w-6 ${data.loadFailed ? "text-amber-600" : "text-emerald-600"}`} aria-hidden />
            <div>
              <p className={`text-sm font-bold ${data.loadFailed ? "text-amber-800 dark:text-amber-200" : "text-emerald-800 dark:text-emerald-200"}`}>
                {data.loadFailed ? "Some data unavailable" : "Live data connected"}
              </p>
              <p className={`text-xs ${data.loadFailed ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}`}>
                Tracking {counts.total} staff member{counts.total === 1 ? "" : "s"}
              </p>
            </div>
          </div>
        </div>
      </div>
      <p className="sr-only">Showing {dateLabel}</p>

      {/* Tabs */}
      <nav aria-label="Staff monitoring sections" className="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {TABS.map((t) => {
          const active = t.id === tab;
          return (
            <Link
              key={t.id}
              href={href({ tab: t.id === "live" ? undefined : t.id, ...(["activity", "screenshots", "history", "device", "monitoring"].includes(t.id) ? { staff: undefined } : {}) })}
              aria-current={active ? "page" : undefined}
              className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
                active
                  ? "border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-300"
                  : `border-transparent hover:text-slate-900 dark:hover:text-slate-100 ${muted}`
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-3 @6xl:grid-cols-6">
        <Kpi label="Total Staff" value={counts.total} total={counts.total} tone="blue" icon={<Users className="h-5 w-5" aria-hidden />} />
        <Kpi label="Present (Office)" value={counts.present} total={counts.total} tone="green" icon={<CheckCircle2 className="h-5 w-5" aria-hidden />} />
        <Kpi label="Remote" value={counts.remote} total={counts.total} tone="sky" icon={<Monitor className="h-5 w-5" aria-hidden />} />
        <Kpi label="On Field" value={counts.field} total={counts.total} tone="violet" icon={<MapPin className="h-5 w-5" aria-hidden />} />
        <Kpi label="Absent" value={counts.absent} total={counts.total} tone="rose" icon={<UserX className="h-5 w-5" aria-hidden />} />
        <Kpi label="Late Today" value={counts.late} total={counts.total} tone="amber" icon={<Clock className="h-5 w-5" aria-hidden />} />
      </div>

      {tab === "live" ? (
        <>
          {date === today && overview?.settings.enabled ? <AutoRefresh /> : null}
          <div className="grid grid-cols-1 items-start gap-5 @4xl:grid-cols-2 @7xl:grid-cols-[1.05fr_1.2fr_1fr]">
            {/* Staff list */}
            <Panel
              title="Staff List"
              action={
                <AutoSubmitForm hidden={{ date: date === today ? undefined : date, q: q || undefined }}>
                  <label className="sr-only" htmlFor="monitor-status">Filter by status</label>
                  <select
                    id="monitor-status"
                    name="status"
                    defaultValue={status}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    {STATUS_FILTERS.map((f) => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>
                </AutoSubmitForm>
              }
            >
              <AutoSubmitForm hidden={{ date: date === today ? undefined : date, status: status === "all" ? undefined : status }} className="relative mb-3">
                <Search className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${muted}`} aria-hidden />
                <label className="sr-only" htmlFor="monitor-search">Search staff</label>
                <input
                  id="monitor-search"
                  type="search"
                  name="q"
                  defaultValue={q}
                  placeholder="Search staff... (press Enter)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </AutoSubmitForm>
              {filtered.length === 0 ? (
                <p className={`rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm dark:border-slate-700 ${muted}`}>
                  {data.staff.length === 0 ? "No active staff accounts yet." : "No staff match these filters."}
                </p>
              ) : (
                <ul className="max-h-[34rem] space-y-1 overflow-y-auto pr-1">
                  {filtered.map((s) => {
                    const active = s.id === selected?.id;
                    return (
                      <li key={s.id}>
                        <Link
                          href={href({ staff: s.id })}
                          aria-current={active ? "true" : undefined}
                          className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                            active
                              ? "border-sky-200 bg-sky-50 dark:border-sky-500/30 dark:bg-sky-500/10"
                              : "border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60"
                          }`}
                        >
                          <Avatar s={s} />
                          <span className="min-w-0 flex-1">
                            <span className={`block truncate text-sm font-semibold ${strong}`}>{s.name}</span>
                            <span className={`block truncate text-[11px] ${muted}`}>{s.position}</span>
                          </span>
                          <span className="flex w-28 shrink-0 flex-col items-end gap-0.5 text-right">
                            <StatusBadge s={s} />
                            <span className={`flex items-center gap-1 text-[11px] font-semibold tabular-nums ${strong}`}>
                              <Clock className={`h-3 w-3 ${muted}`} aria-hidden />
                              {clock(s.checkInAt)}
                            </span>
                            <span className={`w-full truncate text-[10px] ${muted}`}>{s.locationLabel}</span>
                          </span>
                          <ChevronRight className={`h-4 w-4 shrink-0 ${muted}`} aria-hidden />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            {/* Middle column: full-width row under the list + activity at medium widths */}
            <div className="space-y-5 @4xl:order-last @4xl:col-span-2 @7xl:order-none @7xl:col-span-1">
              <Panel
                title={
                  <span className="flex items-center gap-2">
                    Staff Locations
                    {date === today ? (
                      <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden /> Live
                      </span>
                    ) : null}
                  </span>
                }
                subtitle="Where each staff member checked in from (work mode and branch)"
              >
                <div className="grid grid-cols-2 gap-3 @4xl:grid-cols-4 @7xl:grid-cols-2">
                  {(
                    [
                      { key: "present", title: "Office", icon: <Building2 className="h-4 w-4" aria-hidden />, tone: "text-emerald-600" },
                      { key: "remote", title: "Remote (home)", icon: <Monitor className="h-4 w-4" aria-hidden />, tone: "text-sky-600" },
                      { key: "field", title: "On field", icon: <MapPin className="h-4 w-4" aria-hidden />, tone: "text-violet-600" },
                      { key: "absent", title: "Not checked in", icon: <UserX className="h-4 w-4" aria-hidden />, tone: "text-rose-600" },
                    ] as const
                  ).map((g) => {
                    const members = data.staff.filter((s) => s.status === g.key);
                    return (
                      <div key={g.key} className="min-h-[7.5rem] rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                        <p className={`flex items-center gap-1.5 text-xs font-bold ${g.tone}`}>
                          {g.icon}
                          {g.title}
                          <span className={`ml-auto tabular-nums ${muted}`}>{members.length}</span>
                        </p>
                        {members.length === 0 ? (
                          <p className={`mt-3 text-xs ${muted}`}>Nobody</p>
                        ) : (
                          <ul className="mt-2 flex flex-wrap gap-1.5">
                            {members.map((m) => (
                              <li key={m.id}>
                                <Link
                                  href={href({ staff: m.id })}
                                  title={`${m.name} · ${m.locationLabel}`}
                                  className={`flex h-8 min-w-8 items-center justify-center rounded-full px-1 text-[11px] font-bold ring-2 ring-white dark:ring-slate-900 ${toneFor(m.id)} ${m.id === selected?.id ? "outline outline-2 outline-sky-500" : ""}`}
                                >
                                  {m.initials}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className={`mt-3 text-[11px] ${muted}`}>GPS coordinates are not recorded at check-in, so no map is shown.</p>
              </Panel>

              <Panel
                title="Latest Check-ins"
                action={
                  <Link href={href({ tab: "attendance" })} className="text-xs font-semibold text-sky-600 hover:text-sky-700 dark:text-sky-400">
                    View All →
                  </Link>
                }
              >
                {checkedInSorted.length === 0 ? (
                  <p className={`py-6 text-center text-sm ${muted}`}>No check-ins recorded for this day.</p>
                ) : (
                  <ul className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @4xl:grid-cols-5">
                    {checkedInSorted.slice(0, 5).map((s) => (
                      <li key={s.id} className="text-center">
                        <Link href={href({ staff: s.id })} className="block rounded-xl bg-slate-50 p-3 hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800">
                          <Avatar s={s} size="mx-auto h-12 w-12 text-sm" />
                          <p className={`mt-2 text-xs font-bold tabular-nums ${strong}`}>{clock(s.checkInAt)}</p>
                          <p className={`truncate text-[11px] font-semibold ${strong}`}>{s.name}</p>
                          <p className={`truncate text-[10px] ${muted}`}>{s.locationLabel}</p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>

            {/* Right column */}
            <div className="space-y-5">
              <Panel
                title="Current Activity"
              >
                {!selected ? (
                  <p className={`py-8 text-center text-sm ${muted}`}>Select a staff member to see their day.</p>
                ) : (
                  <>
                    <div className="flex items-center gap-3">
                      <Avatar s={selected} size="h-14 w-14 text-base" />
                      <div className="min-w-0 flex-1">
                        <p className={`truncate text-base font-bold ${strong}`}>{selected.name}</p>
                        <p className={`truncate text-xs ${muted}`}>{selected.position}</p>
                      </div>
                      <span
                        className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                          selected.online
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${selected.online ? "bg-emerald-500" : "bg-slate-400"}`} aria-hidden />
                        {selected.online ? "Online" : selected.status === "absent" ? "Absent" : "Offline"}
                      </span>
                    </div>

                    <div role="tablist" className="mt-4 flex gap-4 border-b border-slate-200 text-sm dark:border-slate-800">
                      <Link href={href({ panel: undefined })} role="tab" aria-selected={panel === "info"} className={`-mb-px border-b-2 pb-2 font-semibold ${panel === "info" ? "border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-300" : `border-transparent ${muted}`}`}>
                        Live Info
                      </Link>
                      <Link href={href({ panel: "summary" })} role="tab" aria-selected={panel === "summary"} className={`-mb-px border-b-2 pb-2 font-semibold ${panel === "summary" ? "border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-300" : `border-transparent ${muted}`}`}>
                        Today&apos;s Summary
                      </Link>
                    </div>

                    {panel === "info" ? (
                      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4">
                        <InfoCell icon={<Clock className="h-4 w-4" aria-hidden />} label="Check-in Time" value={clock(selected.checkInAt)} />
                        <InfoCell icon={<Clock className="h-4 w-4" aria-hidden />} label="Check-out Time" value={clock(selected.checkOutAt)} />
                        <InfoCell icon={<MapPin className="h-4 w-4" aria-hidden />} label="Current Location" value={selected.locationLabel} />
                        <InfoCell
                          icon={<Users className="h-4 w-4" aria-hidden />}
                          label="Work Status"
                          value={selected.presence ? (PRESENCE_LABELS[selected.presence] ?? selected.presence) : "No update today"}
                        />
                        <InfoCell icon={<Monitor className="h-4 w-4" aria-hidden />} label={liveNow ? "Current Activity" : tracked ? "Last Activity" : "Portal Page"} value={tracked ? currentActivity(tracked, Boolean(liveNow)) : none} note={!tracked} />
                        <InfoCell icon={<Clock className="h-4 w-4" aria-hidden />} label="Active on Portal" value={tracked ? durationLabel(tracked.active) : none} note={!tracked} />
                        <InfoCell icon={<MonitorSmartphone className="h-4 w-4" aria-hidden />} label="Device" value={device ? `${device.os} · ${device.type}` : none} note={!device} />
                        <InfoCell icon={<Globe className="h-4 w-4" aria-hidden />} label="Browser" value={device?.browser ?? none} note={!device} />
                      </div>
                    ) : (
                      <dl className="mt-4 space-y-3 text-sm">
                        {[
                          ["Status", selected.isLate ? "Late" : STATUS_STYLE[selected.status].label],
                          ["Work mode", selected.workMode ? (MODE_LABELS[selected.workMode] ?? selected.workMode) : "-"],
                          ["Time worked", hoursWorked(selected) ?? "-"],
                          ["Focus", selected.focus ?? "-"],
                          ["End-of-day report", selected.reportStatus ? selected.reportStatus.replace(/_/g, " ") : "-"],
                        ].map(([k, v]) => (
                          <div key={k} className="flex justify-between gap-3 border-b border-slate-100 pb-2 dark:border-slate-800">
                            <dt className={muted}>{k}</dt>
                            <dd className={`text-right font-semibold capitalize ${strong}`}>{v}</dd>
                          </div>
                        ))}
                      </dl>
                    )}

                    <div className="mt-5 flex flex-wrap gap-2">
                      <Link
                        href={`/admin/staff/${selected.id}`}
                        className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-center text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        View profile
                      </Link>
                      <Link
                        href="/workspace/team-chat"
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden /> Send message
                      </Link>
                      {overview ? (
                        <Link href={monitoringPersonPath(selected.id, date === today ? undefined : date)} className="w-full rounded-lg bg-sky-600 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-sky-700">
                          {canWatch ? "Watch live screen and monitoring details" : "View monitoring details"}
                        </Link>
                      ) : null}
                    </div>
                  </>
                )}
              </Panel>

              <Panel
                title="Activity Timeline"
                action={
                  <Link href={href({ tab: "attendance" })} className="text-xs font-semibold text-sky-600 hover:text-sky-700 dark:text-sky-400">
                    View All →
                  </Link>
                }
              >
                {events.length === 0 ? (
                  <p className={`py-6 text-center text-sm ${muted}`}>No activity recorded for this day.</p>
                ) : (
                  <ol className="space-y-3">
                    {events.slice(0, 7).map((e, i) => (
                      <li key={`${e.staff.id}-${e.at}-${i}`} className="flex items-start gap-3">
                        <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${e.dot}`} aria-hidden />
                        <span className={`w-11 shrink-0 text-xs font-semibold tabular-nums ${muted}`}>{clock(e.at)}</span>
                        <span className={`min-w-0 text-sm ${strong}`}>
                          <span className="font-semibold">{e.staff.name}</span> {e.text}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </Panel>
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-5 @5xl:grid-cols-[2fr_1fr]">
            <Panel title="Attendance & Compliance">
              <div className="grid grid-cols-2 gap-3 @4xl:grid-cols-4">
                <ProgressRow icon={<CheckCircle2 className="h-4 w-4" aria-hidden />} label="Checked in" value={data.compliance.checkedIn} total={counts.total} tone="bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300" />
                <ProgressRow icon={<MapPin className="h-4 w-4" aria-hidden />} label="Presence updated" value={data.compliance.presenceUpdated} total={counts.total} tone="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300" />
                <ProgressRow icon={<Users className="h-4 w-4" aria-hidden />} label="Daily reports filed" value={data.compliance.reportsFiled} total={counts.total} tone="bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300" />
                <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
                      <ShieldCheck className="h-4 w-4" aria-hidden />
                    </span>
                    <div>
                      <p className={`text-xs ${muted}`}>Attendance flags</p>
                      <p className={`text-lg font-bold tabular-nums ${strong}`}>{counts.late + alerts.filter((a) => a.key.startsWith("eod")).length}</p>
                    </div>
                  </div>
                  <p className="mt-3">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        counts.late + alerts.filter((a) => a.key.startsWith("eod")).length === 0
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                      }`}
                    >
                      {counts.late + alerts.filter((a) => a.key.startsWith("eod")).length === 0 ? "No Issues" : "Needs review"}
                    </span>
                  </p>
                </div>
              </div>
            </Panel>

            <Panel
              title="Alerts & Notifications"
              action={
                <Link href="/admin/notifications" className="text-xs font-semibold text-sky-600 hover:text-sky-700 dark:text-sky-400">
                  View All →
                </Link>
              }
            >
              {alerts.length === 0 && absentStaff.length === 0 ? (
                <p className={`py-4 text-center text-sm ${muted}`}>No alerts for this day.</p>
              ) : (
                <ul className="space-y-3">
                  {alerts.slice(0, 4).map((a) => (
                    <li key={a.key} className="flex items-start gap-3">
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${a.tone}`}>{a.icon}</span>
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm font-semibold ${strong}`}>{a.title}</p>
                        <p className={`truncate text-xs ${muted}`}>{a.text}</p>
                      </div>
                      <span className={`text-[11px] tabular-nums ${muted}`}>{clock(a.at)}</span>
                    </li>
                  ))}
                  {absentStaff.length > 0 ? (
                    <li className="flex items-start gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                        <UserX className="h-4 w-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm font-semibold ${strong}`}>Not checked in</p>
                        <p className={`truncate text-xs ${muted}`}>
                          {absentStaff.slice(0, 3).map((s) => s.name).join(", ")}
                          {absentStaff.length > 3 ? ` +${absentStaff.length - 3} more` : ""}
                        </p>
                      </div>
                    </li>
                  ) : null}
                </ul>
              )}
            </Panel>
          </div>
        </>
      ) : null}

      {tab === "attendance" ? (
        <Panel title="Attendance" subtitle={`Check-in and check-out for ${dateLabel}`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead>
                <tr className={`border-b border-slate-200 text-xs uppercase tracking-wide dark:border-slate-800 ${muted}`}>
                  <th className="py-2 pr-3 font-semibold">Staff</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 pr-3 font-semibold">Check-in</th>
                  <th className="py-2 pr-3 font-semibold">Check-out</th>
                  <th className="py-2 pr-3 font-semibold">Time worked</th>
                  <th className="py-2 font-semibold">Location</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={`py-10 text-center ${muted}`}>No staff to show.</td>
                  </tr>
                ) : (
                  filtered.map((s) => (
                    <tr key={s.id} className="border-b border-slate-100 dark:border-slate-800/70">
                      <td className="py-2.5 pr-3">
                        <Link href={`/admin/staff/${s.id}`} className="flex items-center gap-2.5">
                          <Avatar s={s} size="h-8 w-8 text-[11px]" />
                          <span>
                            <span className={`block font-semibold ${strong}`}>{s.name}</span>
                            <span className={`block text-[11px] ${muted}`}>{s.position}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="py-2.5 pr-3"><StatusBadge s={s} /></td>
                      <td className={`py-2.5 pr-3 tabular-nums ${strong}`}>{clock(s.checkInAt)}</td>
                      <td className={`py-2.5 pr-3 tabular-nums ${strong}`}>{clock(s.checkOutAt)}</td>
                      <td className={`py-2.5 pr-3 tabular-nums ${strong}`}>{hoursWorked(s) ?? "-"}</td>
                      <td className={`py-2.5 ${muted}`}>{s.locationLabel}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      {tab === "location" ? (
        <Panel title="Location History" subtitle="Work mode recorded at check-in over the last 7 days">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead>
                <tr className={`border-b border-slate-200 text-xs uppercase tracking-wide dark:border-slate-800 ${muted}`}>
                  <th className="py-2 pr-3 font-semibold">Staff</th>
                  {data.historyDates.map((d) => (
                    <th key={d} className="py-2 pr-3 font-semibold">
                      {new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", weekday: "short", day: "numeric", month: "short" })}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => {
                  const days = new Map((data.history.get(s.id) ?? []).map((h) => [h.date, h]));
                  return (
                    <tr key={s.id} className="border-b border-slate-100 dark:border-slate-800/70">
                      <td className={`py-2.5 pr-3 font-semibold ${strong}`}>{s.name}</td>
                      {data.historyDates.map((d) => {
                        const h = days.get(d);
                        return (
                          <td key={d} className="py-2.5 pr-3">
                            {h ? (
                              <span
                                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                  h.workMode === "remote"
                                    ? STATUS_STYLE.remote.cls
                                    : h.isLate
                                      ? STATUS_STYLE.late.cls
                                      : STATUS_STYLE.present.cls
                                }`}
                              >
                                {h.workMode ? (MODE_LABELS[h.workMode] ?? h.workMode) : "Checked in"}
                              </span>
                            ) : (
                              <span className={muted}>-</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      {tab === "reports" ? <StaffActivityCenter searchParams={{ date, staff: pick(searchParams.staff), view: pick(searchParams.view) }} /> : null}
      {tab === "screenshots" ? <>
        <ScreenBoard {...monitor} />
        {impersonationNotice ? (
          <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
            {impersonationNotice === "not-configured"
              ? "Delegated access is not configured on this server. Ask an administrator to complete the approved Supabase signing-key setup."
              : impersonationNotice === "invalid"
                ? "Select a valid employee account."
                : "Impersonation could not be started. Confirm the database migration and employee eligibility, then try again."}
          </p>
        ) : null}
        <ScreenshotImpersonationPanel />
      </> : null}
      {tab === "activity" ? <PortalActivity {...monitor} /> : null}
      {tab === "history" ? <HistoryBoard {...monitor} /> : null}
      {tab === "device" ? <DeviceBoard {...monitor} /> : null}
      {tab === "monitoring" ? <MonitoringSetup {...monitor} /> : null}
    </div>
  );
}
