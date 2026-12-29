import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, Monitor, MonitorOff, Radio, ShieldCheck } from "lucide-react";
import { AutoSubmitForm } from "@/components/activity/auto-submit-form";
import { CardLivePreview, LiveScreen } from "@/components/monitoring/live-screen";
import { AutoRefresh, DeleteDayButton, DeleteRangeForm, MonitoringSettingsForm, RemoveComputerButton, ScreenshotGallery } from "@/components/monitoring/admin-controls";
import {
  loadConsentHistory, loadDesktopOverview, loadMonitoringDay, loadMonitoringDeletions, loadMonitoringHistory, loadMonitoringViews, loadScreenshots,
  type DesktopTotal, type DesktopUse, type MonitoringConsent, type MonitoringOverview, type MonitoringSummary, type ScreenshotItem,
} from "@/lib/monitoring/admin";
import {
  BREAK_STATUSES, MONITORING_TZ, MONITORING_UPDATE, ONLINE_WINDOW_MS, desktopLabel, durationLabel, hoursLabel, monitoringPersonPath, pageLabel, secondsLabel, withinWorkHours,
  type ActivityState,
} from "@/lib/monitoring/policy";
import { clock } from "@/lib/staff-activity";
import { PRESENCE_LABELS, type MonitorStaff } from "@/lib/staff-monitoring";

const card = "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60";
const muted = "text-slate-500 dark:text-slate-400";
const strong = "text-slate-900 dark:text-slate-100";
const link = "font-semibold text-sky-700 hover:underline dark:text-sky-300";

const STATE: Record<ActivityState, { label: string; bar: string; chip: string }> = {
  active: { label: "Active", bar: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  idle: { label: "Idle", bar: "bg-amber-400", chip: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" },
  away: { label: "Outside portal", bar: "bg-slate-400", chip: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
};
const CONSENT: Record<MonitoringConsent["state"], { label: string; chip: string }> = {
  accepted: { label: "Accepted", chip: STATE.active.chip },
  outdated: { label: "Needs new agreement", chip: STATE.idle.chip },
  withdrawn: { label: "Withdrawn", chip: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" },
  none: { label: "Not accepted", chip: STATE.away.chip },
};
const SURFACE = { monitor: "Entire screen", window: "Window", browser: "Browser tab", unknown: "Screen" };
const VERB: Record<string, string> = { insert: "Added", update: "Updated", delete: "Deleted" };

export type MonitoringProps = {
  overview: MonitoringOverview | null;
  staff: MonitorStaff[];
  date: string;
  today: string;
  href: (over: Record<string, string | undefined>) => string;
};

function Box({ title, note, action, children }: { title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${card} min-w-0 p-5`}>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className={`text-sm font-bold ${strong}`}>{title}</h3>
          {note ? <p className={`mt-0.5 text-xs ${muted}`}>{note}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function Chip({ label, chip }: { label: string; chip: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ${chip}`}>{label}</span>;
}

function Empty({ children }: { children: ReactNode }) {
  return <p className={`rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm dark:border-slate-700 ${muted}`}>{children}</p>;
}

function NotReady() {
  return (
    <section className={`${card} px-6 py-12 text-center`}>
      <ShieldCheck className="mx-auto size-8 text-slate-400" />
      <h3 className={`mt-3 text-base font-bold ${strong}`}>Monitoring could not be loaded</h3>
      <p className={`mx-auto mt-1 max-w-md text-sm ${muted}`}>If this is the first time, run the <code>{MONITORING_UPDATE}</code> database update. Then refresh this page.</p>
    </section>
  );
}

export function liveState(summary: MonitoringSummary | undefined, now = Date.now()) {
  if (!summary) return null;
  if (summary.screenSharing || now - Date.parse(summary.lastSeen) < ONLINE_WINDOW_MS) return summary.state;
  return null;
}

export function currentActivity(summary: MonitoringSummary, live: boolean) {
  const appFresh = summary.app && summary.appSeen && (!live || new Date().getTime() - Date.parse(summary.appSeen) < ONLINE_WINDOW_MS);
  if (appFresh && (summary.state === "away" || !summary.page)) return desktopLabel({ app: summary.app!, title: summary.appTitle, website: summary.website });
  if (!summary.page) return "No portal page";
  return live && summary.state === "away" ? "Other tab or app" : pageLabel(summary.page);
}

function appNow(summary: MonitoringSummary | undefined, live: boolean) {
  if (!summary?.app || !summary.appSeen) return null;
  if (live && new Date().getTime() - Date.parse(summary.appSeen) >= ONLINE_WINDOW_MS) return null;
  return desktopLabel({ app: summary.app, title: summary.appTitle, website: summary.website });
}

const consentOf = (overview: MonitoringOverview, id: string): MonitoringConsent => overview.consents.get(id) ?? { state: "none", at: null };
const stamp = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: MONITORING_TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dayLabel = (day: string) => new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-GB", { timeZone: MONITORING_TZ, weekday: "short", day: "numeric", month: "short", year: "numeric" });

function desktopAt(desktop: DesktopUse[], iso: string) {
  const at = Date.parse(iso);
  return desktop.find((item) => Date.parse(item.start) <= at && at <= Date.parse(item.end) + 5_000);
}

function caption(shot: ScreenshotItem, desktop: DesktopUse[]) {
  if (shot.page) return pageLabel(shot.page);
  const used = desktopAt(desktop, shot.at);
  if (used) return desktopLabel(used);
  return shot.surface === "browser" ? SURFACE.browser : "Other tab or app";
}

function Banner({ overview, href, today }: Pick<MonitoringProps, "href"> & { overview: MonitoringOverview; today: boolean }) {
  const { settings } = overview;
  if (!settings.enabled) {
    return (
      <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
        Monitoring is off. Review the agreement and turn it on to start.
        <Link href={href({ tab: "monitoring", staff: undefined })} className="font-bold underline">Open monitoring setup</Link>
      </p>
    );
  }
  const live = today && withinWorkHours(settings);
  return (
    <p className={`${card} flex flex-wrap items-center gap-2 px-4 py-2.5 text-xs ${muted}`}>
      <span className={`size-2 rounded-full ${live ? "bg-emerald-500" : "bg-slate-400"}`} />
      <span className={`font-semibold ${strong}`}>{!today ? "Past day" : live ? "Monitoring is running" : "Monitoring is on · outside working hours"}</span>
      {hoursLabel(settings)}
    </p>
  );
}

function Split({ summary }: { summary: MonitoringSummary }) {
  const total = summary.active + summary.idle + summary.away;
  if (!total) return <span />;
  return (
    <div className="flex h-2 w-32 shrink overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" title={`Active ${durationLabel(summary.active)}, idle ${durationLabel(summary.idle)}, outside ${durationLabel(summary.away)}`}>
      {(["active", "idle", "away"] as const).map((key) => <span key={key} className={STATE[key].bar} style={{ width: `${(summary[key] / total) * 100}%` }} />)}
    </div>
  );
}

function Legend() {
  return (
    <div className={`flex flex-wrap gap-3 text-[11px] ${muted}`}>
      {Object.values(STATE).map((item) => <span key={item.label} className="flex items-center gap-1.5"><span className={`size-2 rounded-full ${item.bar}`} />{item.label}</span>)}
    </div>
  );
}

export function liveBlock(overview: MonitoringOverview, person: MonitorStaff, isToday: boolean) {
  const { settings } = overview;
  if (!isToday) return "Live view is only available for today.";
  if (!settings.enabled) return "Monitoring is off.";
  if (!settings.screenshotsEnabled) return "Screen sharing is turned off.";
  if (consentOf(overview, person.id).state !== "accepted") return "Waiting for this staff member to accept the monitoring agreement.";
  if (person.checkOutAt || person.presence === "checked_out") return "Checked out for today.";
  if (person.presence && BREAK_STATUSES.includes(person.presence)) return "On a break.";
  if (!withinWorkHours(settings)) return "Outside working hours.";
  const row = overview.summaries.get(person.id);
  if (row?.screenSharing) return null;
  if (!liveState(row)) return "This staff member isn't on the portal right now.";
  return "On the portal, but not sharing their screen right now.";
}

function personPath(id: string, date: string, today: string) {
  return monitoringPersonPath(id, date === today ? undefined : date);
}

function NowChip({ row, isToday }: { row: MonitoringSummary | undefined; isToday: boolean }) {
  if (!row) return <span className={`text-xs ${muted}`}>No activity</span>;
  const live = isToday ? liveState(row) : null;
  if (live) return <Chip {...STATE[live]} />;
  return <span className={`text-xs tabular-nums ${muted}`}>{isToday ? `Last seen ${clock(row.lastSeen)}` : `${clock(row.firstSeen)}–${clock(row.lastSeen)}`}</span>;
}

function Bars({ items, empty }: { items: DesktopTotal[]; empty: string }) {
  if (!items.length) return <Empty>{empty}</Empty>;
  const most = items[0]!.seconds || 1;
  return (
    <ul className="max-h-72 space-y-3 overflow-y-auto pr-1">
      {items.map((item) => (
        <li key={item.name}>
          <div className="flex justify-between gap-3 text-xs">
            <span className={`truncate font-medium ${strong}`} title={item.name}>{item.name}</span>
            <span className={`shrink-0 tabular-nums ${muted}`}>{secondsLabel(item.seconds)}</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.max(2, (item.seconds / most) * 100)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

export async function PortalActivity({ overview, staff, date, today, href }: MonitoringProps) {
  if (!overview) return <NotReady />;
  const rows = [...staff].sort((a, b) => Number(overview.summaries.has(b.id)) - Number(overview.summaries.has(a.id)) || a.name.localeCompare(b.name));
  const isToday = date === today;
  return (
    <div className="space-y-5">
      {isToday && overview.settings.enabled ? <AutoRefresh /> : null}
      <Banner overview={overview} href={href} today={isToday} />
      <Box title="Activity" note="Pick a staff member to see their live screen, timeline, apps and screenshots." action={<Legend />}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className={`text-xs ${muted}`}>
              <tr className="border-b border-slate-200 dark:border-slate-800">
                {["Staff", isToday ? "Now" : "Seen", isToday ? "Current activity" : "Last activity", "Active", "Idle", "Day split", "Screenshots", "Agreement"].map((label) => <th key={label} className="py-2 pr-3 font-semibold">{label}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((item) => {
                const row = overview.summaries.get(item.id);
                const live = isToday ? liveState(row) : null;
                const activity = row ? currentActivity(row, Boolean(live)) : "-";
                return (
                  <tr key={item.id} className={row ? "hover:bg-slate-50 dark:hover:bg-slate-800/40" : ""}>
                    <td className="py-2.5 pr-3">
                      <Link href={personPath(item.id, date, today)} className={link}>{item.name}</Link>
                      <span className={`block text-[11px] ${muted}`}>{item.position}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-xs">
                      {!row ? <span className={muted}>No activity</span> : isToday ? (
                        live ? <span className="flex items-center gap-1.5"><Chip {...STATE[live]} />{row.screenSharing ? <Monitor aria-label="Sharing screen" className="size-3.5 text-sky-600" /> : null}</span> : <span className={muted}>Last seen {clock(row.lastSeen)}</span>
                      ) : <span className="tabular-nums">{clock(row.firstSeen)}–{clock(row.lastSeen)}</span>}
                    </td>
                    <td className={`max-w-64 truncate py-2.5 pr-3 text-xs ${strong}`} title={activity}>{activity}</td>
                    <td className={`py-2.5 pr-3 text-xs font-semibold tabular-nums ${strong}`}>{row ? durationLabel(row.active) : "-"}</td>
                    <td className={`py-2.5 pr-3 text-xs tabular-nums ${muted}`}>{row ? durationLabel(row.idle) : "-"}</td>
                    <td className="py-2.5 pr-3">{row ? <Split summary={row} /> : null}</td>
                    <td className="py-2.5 pr-3 text-xs tabular-nums">{row?.screenshots ? <Link href={personPath(item.id, date, today)} className={link}>{row.screenshots}</Link> : "-"}</td>
                    <td className="py-2.5 pr-3"><Chip {...CONSENT[consentOf(overview, item.id).state]} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Box>
    </div>
  );
}

export async function ScreenBoard({ overview, staff, date, today, href }: MonitoringProps) {
  if (!overview) return <NotReady />;
  const isToday = date === today;
  const rank = (person: MonitorStaff) => (!liveBlock(overview, person, isToday) ? 0 : isToday && liveState(overview.summaries.get(person.id)) ? 1 : overview.summaries.has(person.id) ? 2 : 3);
  const people = [...staff].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const sharingNow = isToday ? staff.filter((item) => !liveBlock(overview, item, true)).length : 0;

  return (
    <div className="space-y-5">
      {isToday && overview.settings.enabled ? <AutoRefresh every={30_000} /> : null}
      <Banner overview={overview} href={href} today={isToday} />
      <Box
        title="Staff screens"
        note={isToday ? `${sharingNow} of ${staff.length} sharing their screen now. Open anyone to watch their live screen with full monitoring details.` : "Open anyone to see their full monitoring details for this day."}
      >
        {people.length ? (
          <ul className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3 @7xl:grid-cols-4">
            {people.map((person) => {
              const row = overview.summaries.get(person.id);
              const shotId = row?.lastScreenshotId;
              const blocked = liveBlock(overview, person, isToday);
              const device = overview.devices.find((item) => item.userId === person.id);
              const details = personPath(person.id, date, today);
              const activity = row ? currentActivity(row, Boolean(isToday && liveState(row))) : person.locationLabel;
              return (
                <li key={person.id} className={`flex flex-col overflow-hidden rounded-xl border ${!blocked ? "border-rose-400/60" : "border-slate-200 dark:border-slate-800"}`}>
                  <Link href={details} aria-label={`Open ${person.name}'s monitoring`} className="relative block aspect-video bg-slate-900">
                    {shotId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/monitoring/screenshot?id=${shotId}`} alt={`Latest screenshot of ${person.name}`} loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full flex-col items-center justify-center gap-1.5 px-4 text-center text-xs text-slate-400">
                        <MonitorOff className="size-6" />
                        {isToday ? blocked ?? "Sharing now. Open to watch live." : "No screenshot this day."}
                      </span>
                    )}
                    {!blocked ? <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white"><span className="size-1.5 rounded-full bg-white" /> Sharing</span> : null}
                    {shotId && row?.lastScreenshot ? <span className="absolute bottom-2 right-2 rounded bg-slate-950/75 px-1.5 py-0.5 text-[10px] tabular-nums text-white">Saved {clock(row.lastScreenshot)}</span> : null}
                  </Link>
                  <div className="flex flex-1 flex-col gap-2 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className={`truncate text-sm font-bold ${strong}`}>{person.name}</p>
                        <p className={`truncate text-[11px] ${muted}`}>{person.position}</p>
                      </div>
                      <NowChip row={row} isToday={isToday} />
                    </div>
                    <p className={`truncate text-xs ${strong}`} title={activity}>{activity}</p>
                    {row ? (
                      <div className={`flex items-center justify-between gap-2 text-[11px] ${muted}`}>
                        <Split summary={row} />
                        <span className="shrink-0 tabular-nums">{durationLabel(row.active)} active</span>
                      </div>
                    ) : null}
                    {!row || consentOf(overview, person.id).state !== "accepted" ? <span><Chip {...CONSENT[consentOf(overview, person.id).state]} /></span> : null}
                    {device ? <p className={`truncate text-[11px] ${muted}`}>{device.browser} · {device.os}</p> : null}
                    {!blocked ? <CardLivePreview userId={person.id} name={person.name} /> : null}
                    <div className="mt-auto pt-1">
                      <Link href={details} className={!blocked ? "inline-flex w-full items-center justify-center gap-1 rounded-lg bg-rose-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-rose-700" : "block w-full rounded-lg border border-slate-200 px-2 py-1.5 text-center text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"}>
                        {!blocked ? <><Radio className="size-3.5" /> Watch live and details</> : "View details"}
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <Empty>No active staff accounts yet.</Empty>}
      </Box>
    </div>
  );
}

function viewText(view: { admin: string; kind: string; day: string }, person: string) {
  if (view.kind === "live") return `${view.admin} watched ${person}'s live screen`;
  return `${view.admin} viewed ${person}'s ${view.kind} for ${view.day}`;
}

export async function PersonMonitoring({ overview, people, person, date, today }: {
  overview: MonitoringOverview | null; people: MonitorStaff[]; person: MonitorStaff; date: string; today: string;
}) {
  const isToday = date === today;
  const back = `/admin/staff/activity?tab=screenshots${isToday ? "" : `&date=${date}`}`;
  const index = people.findIndex((item) => item.id === person.id);
  const previous = people.length > 1 ? people[(index - 1 + people.length) % people.length] : null;
  const next = people.length > 1 ? people[(index + 1) % people.length] : null;
  const navLink = "inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

  const header = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={back} className={navLink}><ArrowLeft className="size-3.5" /> All staff screens</Link>
        {previous && next ? (
          <div className="flex gap-2">
            <Link href={personPath(previous.id, date, today)} title={previous.name} className={navLink} prefetch={false}><ArrowLeft className="size-3.5" /> Previous</Link>
            <Link href={personPath(next.id, date, today)} title={next.name} className={navLink} prefetch={false}>Next <ArrowRight className="size-3.5" /></Link>
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-sky-100 text-base font-bold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">{person.initials}</span>
          <div className="min-w-0">
            <h2 className={`truncate text-2xl font-bold tracking-tight ${strong}`}>{person.name}</h2>
            <p className={`truncate text-sm ${muted}`}>{person.position}{person.department ? ` · ${person.department}` : ""}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <AutoSubmitForm className={`${card} px-3 py-2`}>
            <input type="date" name="date" aria-label="Date" defaultValue={date} max={today} className={`bg-transparent text-sm font-semibold outline-none ${strong}`} />
          </AutoSubmitForm>
          <Link href={`/admin/staff/${person.id}`} className={navLink}>Profile</Link>
        </div>
      </div>
    </div>
  );

  if (!overview) return <div className="@container space-y-5">{header}<NotReady /></div>;

  const summary = overview.summaries.get(person.id);
  const consent = consentOf(overview, person.id);
  const blocked = liveBlock(overview, person, isToday);
  const [day, shots, history, consents, views] = await Promise.all([
    summary ? loadMonitoringDay(person.id, date) : null,
    summary?.screenshots ? loadScreenshots(date, person.id) : [],
    loadMonitoringHistory(person.id, 90),
    loadConsentHistory(person.id),
    loadMonitoringViews(person.id),
  ]);
  const desktop = day?.desktop ?? [];
  const devices = overview.devices.filter((item) => item.userId === person.id);
  const computers = overview.computers.filter((item) => item.userId === person.id);
  const live = isToday ? liveState(summary) : null;
  const top = day?.usage[0];
  const most = top ? top.active + top.idle || 1 : 1;
  const app = appNow(summary, Boolean(live));
  const facts: [string, ReactNode][] = [
    ["Portal status", <NowChip key="now" row={summary} isToday={isToday} />],
    [live ? "Current page" : "Last page", summary?.page ? (live === "away" ? "Outside the portal" : pageLabel(summary.page)) : "-"],
    ...(overview.settings.desktopEnabled || app ? [[live ? "App in use" : "Last app", app ?? (computers.length ? "No recent activity" : "GG Work Monitor not installed")] as [string, ReactNode]] : []),
    ["Screen sharing", !isToday ? (summary ? durationLabel(summary.sharing) : "-") : live && summary?.screenSharing ? `Sharing · ${SURFACE[summary.surface ?? "unknown"]}` : summary?.sharing ? `Not sharing · ${durationLabel(summary.sharing)} today` : "Not shared today"],
    ["Check-in", person.checkInAt ? `${clock(person.checkInAt)}${person.isLate ? " · Late" : ""}` : "Not checked in"],
    ["Check-out", person.checkOutAt ? clock(person.checkOutAt) : "-"],
    ["Location", person.locationLabel],
    ["Work status", person.presence ? PRESENCE_LABELS[person.presence] ?? person.presence : "-"],
    ["Agreement", <span key="consent" className="inline-flex flex-wrap items-center justify-end gap-1.5"><Chip {...CONSENT[consent.state]} />{consent.at ? <span className={`text-xs ${muted}`}>{stamp(consent.at)}</span> : null}</span>],
  ];

  return (
    <div className="@container space-y-5">
      {isToday && overview.settings.enabled ? <AutoRefresh every={30_000} /> : null}
      {header}
      {!overview.settings.enabled ? <p role="status" className={`${card} px-4 py-3 text-sm ${muted}`}>Monitoring is off. <Link href="/admin/staff/activity?tab=monitoring" className="font-semibold text-sky-600 underline">Open monitoring setup</Link></p> : null}

      <div className="grid grid-cols-1 items-start gap-5 @4xl:grid-cols-[minmax(0,1.7fr)_minmax(17rem,1fr)]">
        <section className={`${card} min-w-0 p-5`}>
          <LiveScreen key={`${person.id}-${date}`} userId={person.id} name={person.name} available={!blocked} reason={blocked} lastShot={shots?.[0]?.id ?? null} lastShotTime={shots?.[0] ? clock(shots[0].at) : null} />
        </section>
        <Box title="Details">
          <dl className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {facts.map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-4 py-2">
                <dt className={`shrink-0 text-xs ${muted}`}>{label}</dt>
                <dd className={`min-w-0 break-words text-right text-xs font-semibold ${strong}`}>{value}</dd>
              </div>
            ))}
          </dl>
          {person.focus ? <p className={`mt-3 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/50 ${strong}`}><span className={muted}>Focus: </span>{person.focus}</p> : null}
        </Box>
      </div>

      {!summary ? (
        <Box title="Activity"><Empty>{consent.state === "accepted" ? "No monitored activity was recorded for this day." : "No monitored activity for this day. Recording starts after this staff member accepts the agreement."}</Empty></Box>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 @3xl:grid-cols-3 @6xl:grid-cols-6">
            {[
              ["Active on portal", durationLabel(summary.active)],
              ["Idle", durationLabel(summary.idle)],
              ["Outside portal", durationLabel(summary.away)],
              ["Computer use", summary.desktopSeconds ? secondsLabel(summary.desktopSeconds) : "-"],
              ["Screen shared", durationLabel(summary.sharing)],
              ["First – last seen", `${clock(summary.firstSeen)} – ${clock(summary.lastSeen)}`],
            ].map(([label, value]) => (
              <div key={label} className={`${card} p-4`}>
                <dt className={`text-xs ${muted}`}>{label}</dt>
                <dd className={`mt-1 text-xl font-bold tabular-nums ${strong}`}>{value}</dd>
              </div>
            ))}
          </dl>

          {!day ? <Box title="Activity"><Empty>This activity could not be loaded. Refresh to try again.</Empty></Box> : (
            <>
              {overview.settings.desktopEnabled || desktop.length ? (
                <div className="grid grid-cols-1 items-start gap-5 @5xl:grid-cols-2">
                  <Box title="Apps and tabs timeline" note="What was on their screen during work">
                    {desktop.length ? (
                      <ol className="max-h-[30rem] space-y-2 overflow-y-auto pr-1">
                        {[...desktop].reverse().map((item) => (
                          <li key={item.id} className="flex items-start gap-3 text-xs">
                            <span className={`w-24 shrink-0 tabular-nums ${muted}`}>{clock(item.start)}–{clock(item.end)}</span>
                            <span className="min-w-0 flex-1">
                              <span className={`block truncate font-semibold ${strong}`}>{item.app}{item.website ? <span className="font-normal text-sky-700 dark:text-sky-300"> · {item.website}</span> : null}</span>
                              {item.title ? <span className={`block truncate ${muted}`} title={item.title}>{item.title}</span> : null}
                            </span>
                            <span className={`shrink-0 tabular-nums ${muted}`}>{secondsLabel(item.seconds)}</span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <Empty>{computers.length ? "No app or tab activity was recorded for this day." : "Apps and browser tabs appear after this staff member installs GG Work Monitor from the monitoring indicator in their portal."}</Empty>
                    )}
                  </Box>
                  <div className="min-w-0 space-y-5">
                    <Box title="Apps used" note="Time spent in each app">
                      <Bars items={day.apps} empty="No apps recorded." />
                    </Box>
                    <Box title="Websites visited" note="Website names only">
                      <Bars items={day.sites} empty="No websites recorded." />
                    </Box>
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 items-start gap-5 @5xl:grid-cols-2">
                <Box title="Portal timeline" action={<Legend />}>
                  {day.blocks.length ? (
                    <ol className="max-h-[26rem] space-y-1.5 overflow-y-auto pr-1">
                      {[...day.blocks].reverse().map((block) => {
                        const used = block.state === "away" ? desktopAt(desktop, block.start) : undefined;
                        const text = block.state === "away" ? (used ? desktopLabel(used) : "Other tab or app") : `${pageLabel(block.page)}${block.state === "idle" ? " · idle" : ""}`;
                        return (
                          <li key={block.start} className="flex items-center gap-3 text-xs">
                            <span className={`w-24 shrink-0 tabular-nums ${muted}`}>{clock(block.start)}–{clock(block.end)}</span>
                            <span className={`h-6 w-1 shrink-0 rounded-full ${STATE[block.state].bar}`} />
                            <span className={`min-w-0 flex-1 truncate ${strong}`} title={text}>{text}</span>
                            <span className={`shrink-0 tabular-nums ${muted}`}>{durationLabel(block.minutes)}</span>
                          </li>
                        );
                      })}
                    </ol>
                  ) : <Empty>No portal activity for this day.</Empty>}
                </Box>
                <div className="min-w-0 space-y-5">
                  <Box title="Portal pages used" note="Time spent on each page, longest first">
                    {day.usage.some((item) => item.active + item.idle > 0) ? (
                      <ul className="max-h-72 space-y-3 overflow-y-auto pr-1">
                        {day.usage.filter((item) => item.active + item.idle > 0).map((item) => (
                          <li key={item.page}>
                            <div className="flex justify-between gap-3 text-xs">
                              <span className={`truncate font-medium ${strong}`} title={item.page}>{pageLabel(item.page)}</span>
                              <span className={`shrink-0 tabular-nums ${muted}`}>{durationLabel(item.active + item.idle)}</span>
                            </div>
                            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-sky-500" style={{ width: `${((item.active + item.idle) / most) * 100}%` }} /></div>
                          </li>
                        ))}
                      </ul>
                    ) : <Empty>No active page time.</Empty>}
                  </Box>
                  <Box title="Changes made" note="Records this person added, updated or deleted while monitored">
                    {day.changes.length ? (
                      <ul className="max-h-60 space-y-2 overflow-y-auto pr-1">
                        {day.changes.map((change) => (
                          <li key={change.id} className="flex gap-3 text-xs">
                            <span className={`w-12 shrink-0 tabular-nums ${muted}`}>{clock(change.at)}</span>
                            <span className={strong}>{VERB[change.action] ?? change.action} <span className="capitalize">{change.entity.replaceAll("_", " ")}</span></span>
                          </li>
                        ))}
                      </ul>
                    ) : <Empty>No recorded changes.</Empty>}
                  </Box>
                </div>
              </div>
            </>
          )}

          <Box title="Devices and browsers">
            {devices.length || computers.length ? (
              <ul className="space-y-2">
                {devices.map((device) => (
                  <li key={`${device.browser}-${device.os}`} className="flex flex-wrap justify-between gap-2 text-xs">
                    <span className={`font-semibold ${strong}`}>{device.browser} · {device.os} · <span className="capitalize">{device.type}</span>{device.screen ? ` · ${device.screen.replace("x", " × ")}` : ""}</span>
                    <span className={`tabular-nums ${muted}`}>{clock(device.firstSeen)}–{clock(device.lastSeen)}</span>
                  </li>
                ))}
                {computers.map((computer) => (
                  <li key={computer.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className={`font-semibold ${strong}`}>GG Work Monitor · {computer.computer ?? "Not installed yet"}
                      <span className={`ml-2 font-normal ${muted}`}>{computer.lastSeen ? `Last seen ${stamp(computer.lastSeen)}` : `Downloaded ${stamp(computer.createdAt)}`}</span>
                    </span>
                    <RemoveComputerButton id={computer.id} name={computer.computer ?? "This computer"} />
                  </li>
                ))}
              </ul>
            ) : <Empty>No devices recorded.</Empty>}
          </Box>

          <Box title="Screenshots" note={shots?.length ? `${shots.length} screenshot${shots.length === 1 ? "" : "s"} · newest first` : undefined}>
            {shots === null ? <Empty>Screenshots could not be loaded. Refresh to try again.</Empty>
              : shots.length ? <ScreenshotGallery shots={shots.map((shot) => ({ id: shot.id, time: clock(shot.at), caption: `${SURFACE[shot.surface]} · ${caption(shot, desktop)}` }))} />
              : <Empty>No screenshots for this day.</Empty>}
          </Box>
        </>
      )}

      <div className="grid grid-cols-1 items-start gap-5 @5xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Box title="Monitoring history" note="Saved until an admin deletes it.">
          {history === null ? <Empty>History could not be loaded.</Empty> : history.length ? (
            <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto pr-1 dark:divide-slate-800">
              {history.map((item) => (
                <li key={item.day} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                  <span className="min-w-0">
                    <Link href={personPath(person.id, item.day, today)} prefetch={false} aria-current={item.day === date ? "page" : undefined} className={link}>{dayLabel(item.day)}</Link>
                    <span className={`block ${muted}`}>{durationLabel(item.active)} active · {item.screenshots} screenshot{item.screenshots === 1 ? "" : "s"}{item.desktopSeconds ? ` · ${secondsLabel(item.desktopSeconds)} computer use` : ""}</span>
                  </span>
                  <DeleteDayButton userId={person.id} name={person.name} day={item.day} />
                </li>
              ))}
            </ul>
          ) : <Empty>No saved history.</Empty>}
        </Box>
        <div className="min-w-0 space-y-5">
          <Box title="Agreement history">
            {consents.length ? (
              <ul className="space-y-2 text-xs">
                {consents.map((item) => (
                  <li key={item.id} className={strong}>Accepted version {item.version} on {stamp(item.acceptedAt)}{item.closedAt ? <span className={muted}> · ended {stamp(item.closedAt)}</span> : null}</li>
                ))}
              </ul>
            ) : <Empty>No agreement accepted yet.</Empty>}
          </Box>
          <Box title="Admin views">
            {views.length ? (
              <ul className="max-h-48 space-y-2 overflow-y-auto pr-1 text-xs">
                {views.map((view) => <li key={view.id} className={strong}><span className={muted}>{stamp(view.at)}</span> · {viewText(view, person.name)}</li>)}
              </ul>
            ) : <Empty>No views yet.</Empty>}
          </Box>
        </div>
      </div>
    </div>
  );
}

export async function DeviceBoard({ overview, staff, date, today, href }: MonitoringProps) {
  if (!overview) return <NotReady />;
  const byId = new Map(staff.map((item) => [item.id, item]));
  const desktop = await loadDesktopOverview(date);
  const now = new Date().getTime();
  return (
    <div className="space-y-5">
      <Banner overview={overview} href={href} today={date === today} />
      <Box title="Apps and websites" note="Recorded by GG Work Monitor. Staff download it from the monitoring indicator in their portal on a Windows computer.">
        {desktop.size ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className={`text-xs ${muted}`}><tr className="border-b border-slate-200 dark:border-slate-800">{["Staff", "Top apps", "Top websites"].map((label) => <th key={label} className="py-2 pr-3 font-semibold">{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {[...desktop].map(([id, use]) => (
                  <tr key={id} className={`align-top ${strong}`}>
                    <td className="py-2.5 pr-3"><Link href={personPath(id, date, today)} className={link}>{byId.get(id)?.name ?? "Staff member"}</Link></td>
                    <td className="py-2.5 pr-3 text-xs">{use.apps.slice(0, 4).map((app) => `${app.name} (${secondsLabel(app.seconds)})`).join(", ")}</td>
                    <td className="py-2.5 pr-3 text-xs">{use.sites.length ? use.sites.slice(0, 4).map((site) => `${site.name} (${secondsLabel(site.seconds)})`).join(", ") : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>No app activity recorded for this day.</Empty>}
      </Box>

      {overview.settings.desktopEnabled || overview.computers.length ? (
        <Box title="GG Work Monitor computers">
          {overview.computers.length ? (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {overview.computers.map((computer) => {
                const online = computer.lastSeen && now - Date.parse(computer.lastSeen) < 5 * 60_000;
                return (
                  <li key={computer.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                    <span className="min-w-0">
                      <Link href={personPath(computer.userId, date, today)} className={`text-sm ${link}`}>{byId.get(computer.userId)?.name ?? "Staff member"}</Link>
                      <span className={`block ${muted}`}>{computer.computer ?? "Downloaded, not installed"}{computer.lastSeen ? ` · Last seen ${stamp(computer.lastSeen)}` : ""}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      <Chip label={online ? "Connected" : computer.lastSeen ? "Offline" : "Pending"} chip={online ? STATE.active.chip : STATE.away.chip} />
                      <RemoveComputerButton id={computer.id} name={computer.computer ?? "This computer"} />
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : <Empty>No computers are connected yet.</Empty>}
        </Box>
      ) : null}

      <Box title="Devices and browsers" note="Browsers staff used to open the portal while monitored.">
        {overview.devices.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className={`text-xs ${muted}`}><tr className="border-b border-slate-200 dark:border-slate-800">{["Staff", "Browser", "System", "Device", "Screen", "Used"].map((label) => <th key={label} className="py-2 pr-3 font-semibold">{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {overview.devices.map((device) => (
                  <tr key={`${device.userId}-${device.browser}-${device.os}`} className={strong}>
                    <td className="py-2.5 pr-3"><Link href={personPath(device.userId, date, today)} className={link}>{byId.get(device.userId)?.name ?? "Staff member"}</Link></td>
                    <td className="py-2.5 pr-3">{device.browser}</td>
                    <td className="py-2.5 pr-3">{device.os}</td>
                    <td className="py-2.5 pr-3 capitalize">{device.type}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{device.screen?.replace("x", " × ") ?? "-"}</td>
                    <td className={`py-2.5 pr-3 text-xs tabular-nums ${muted}`}>{clock(device.firstSeen)}–{clock(device.lastSeen)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>No devices recorded for this day.</Empty>}
      </Box>
    </div>
  );
}

export async function HistoryBoard({ overview, staff, today }: MonitoringProps) {
  if (!overview) return <NotReady />;
  const [history, deletions] = await Promise.all([loadMonitoringHistory(null, 300), loadMonitoringDeletions()]);
  const byId = new Map(staff.map((item) => [item.id, item.name]));
  const name = (id: string | null) => (id && byId.get(id)) || "Staff member";
  return (
    <div className="grid grid-cols-1 items-start gap-5 @5xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
      <Box title="Monitoring history" note="Every saved day, newest first. History stays here until an admin deletes it.">
        {history === null ? <Empty>History could not be loaded. Refresh to try again.</Empty> : history.length ? (
          <div className="max-h-[42rem] overflow-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className={`text-xs ${muted}`}><tr className="border-b border-slate-200 dark:border-slate-800">{["Date", "Staff", "Active", "Computer use", "Screenshots", ""].map((label, i) => <th key={i} className="py-2 pr-3 font-semibold">{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((item) => (
                  <tr key={`${item.userId}-${item.day}`} className={`text-xs ${strong}`}>
                    <td className="whitespace-nowrap py-2.5 pr-3"><Link href={personPath(item.userId, item.day, today)} prefetch={false} className={link}>{dayLabel(item.day)}</Link></td>
                    <td className="py-2.5 pr-3 font-semibold">{name(item.userId)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{durationLabel(item.active)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{item.desktopSeconds ? secondsLabel(item.desktopSeconds) : "-"}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{item.screenshots}</td>
                    <td className="py-2.5 text-right"><DeleteDayButton userId={item.userId} name={name(item.userId)} day={item.day} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>No monitoring history saved yet.</Empty>}
      </Box>
      <div className="min-w-0 space-y-5">
        <Box title="Delete history" note="Permanently removes activity, apps and screenshots for the dates you choose.">
          <DeleteRangeForm people={staff.map(({ id, name }) => ({ id, name }))} today={today} earliest={history?.at(-1)?.day ?? today} />
        </Box>
        <Box title="Deletion log">
          {deletions.length ? (
            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1 text-xs">
              {deletions.map((item) => (
                <li key={item.id} className={strong}>
                  <span className={muted}>{stamp(item.at)}</span> · {item.admin} deleted {item.scope === "screenshot" ? "a screenshot" : "history"} for {item.everyone ? "all staff" : name(item.userId)} ({item.from === item.to ? item.from : `${item.from} to ${item.to}`})
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing has been deleted.</Empty>}
        </Box>
      </div>
    </div>
  );
}

export async function MonitoringSetup({ overview, staff }: MonitoringProps) {
  if (!overview) return <NotReady />;
  const views = await loadMonitoringViews();
  const byId = new Map(staff.map((item) => [item.id, item.name]));
  const accepted = staff.filter((item) => consentOf(overview, item.id).state === "accepted").length;
  return (
    <div className="grid grid-cols-1 items-start gap-5 @5xl:grid-cols-2">
      <Box title="Monitoring setup" note="Have HR review the agreement before you turn this on.">
        <MonitoringSettingsForm settings={overview.settings} />
      </Box>
      <div className="min-w-0 space-y-5">
        <Box title="Agreements" note={`${accepted} of ${staff.length} staff and HR members have accepted the current agreement.`}>
          <ul className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto pr-1 dark:divide-slate-800">
            {staff.map((item) => {
              const consent = consentOf(overview, item.id);
              return (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <Link href={monitoringPersonPath(item.id)} className={`block truncate text-sm font-semibold hover:underline ${strong}`}>{item.name}</Link>
                    <span className={`block truncate text-[11px] ${muted}`}>{item.position}{consent.at ? ` · ${stamp(consent.at)}` : ""}</span>
                  </span>
                  <Chip {...CONSENT[consent.state]} />
                </li>
              );
            })}
          </ul>
        </Box>
        <Box title="Admin access log" note="Recent times an admin opened someone's monitoring details or live screen.">
          {views.length ? (
            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1 text-xs">
              {views.map((view) => <li key={view.id} className={strong}><span className={muted}>{stamp(view.at)}</span> · {viewText(view, byId.get(view.userId) ?? "a staff member")}</li>)}
            </ul>
          ) : <Empty>No views yet.</Empty>}
        </Box>
      </div>
    </div>
  );
}
