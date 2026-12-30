import "server-only";

import { cache } from "react";
import {
  agreementText, type ActivityState, type MonitoringSettings, type ScreenSurface,
} from "@/lib/monitoring/policy";
import { createClient } from "@/lib/supabase/server";
import { agreementSource, loadMonitoringSettings, logMonitoringView, monitoringAdmin, type Db } from "@/lib/monitoring/server";

export type MonitoringSummary = {
  userId: string;
  active: number;
  idle: number;
  away: number;
  sharing: number;
  firstSeen: string;
  lastSeen: string;
  state: ActivityState;
  page: string | null;
  screenSharing: boolean;
  surface: ScreenSurface | null;
  screenshots: number;
  lastScreenshot: string | null;
  lastScreenshotId: string | null;
  desktopSeconds: number;
  app: string | null;
  appTitle: string | null;
  website: string | null;
  appSeen: string | null;
};

export type MonitoringConsent = { state: "accepted" | "outdated" | "withdrawn" | "none"; at: string | null };
export type MonitoringDevice = { userId: string; browser: string; os: string; type: string; screen: string | null; firstSeen: string; lastSeen: string };
export type MonitorComputer = { id: string; userId: string; computer: string | null; createdAt: string; lastSeen: string | null; version: number | null };

export type MonitoringOverview = {
  settings: MonitoringSettings;
  agreement: string[];
  summaries: Map<string, MonitoringSummary>;
  consents: Map<string, MonitoringConsent>;
  devices: MonitoringDevice[];
  computers: MonitorComputer[];
};

function dayRange(day: string) {
  const start = Date.parse(`${day}T00:00:00+05:30`);
  return [new Date(start).toISOString(), new Date(start + 86_400_000).toISOString()] as const;
}

async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>, max = 10_000) {
  const rows: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) return null;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

export const loadMonitoringOverview = cache(async (day: string): Promise<MonitoringOverview | null> => {
  const access = await monitoringAdmin();
  if (!access) return null;
  const { db } = access;
  const settings = await loadMonitoringSettings(db).catch(() => null);
  if (!settings) return null;
  const [summary, consents, devices, computers] = await Promise.all([
    db.rpc("staff_monitoring_summary", { day }),
    all((from, to) => db.from("staff_monitoring_consents").select("user_id, agreement_version, agreement_text, accepted_at, withdrawn_at").order("accepted_at", { ascending: false }).order("id").range(from, to), 5000),
    db.from("staff_monitoring_devices").select("user_id, browser, os, device_type, screen_size, first_seen_at, last_seen_at").eq("work_date", day).order("last_seen_at", { ascending: false }),
    db.from("staff_monitor_devices").select("id, user_id, computer, created_at, last_seen_at, agent_version").is("revoked_at", null).order("created_at", { ascending: false }),
  ]);
  const computerRows = computers.error
    ? await db.from("staff_monitor_devices").select("id, user_id, computer, created_at, last_seen_at").is("revoked_at", null).order("created_at", { ascending: false })
    : computers;
  if (summary.error || !consents || devices.error || computerRows.error) return null;
  const text = agreementSource(settings);
  const consentMap = new Map<string, MonitoringConsent>();
  for (const row of consents) {
    const id = String(row.user_id);
    if (consentMap.has(id)) continue;
    if (row.withdrawn_at) consentMap.set(id, { state: "withdrawn", at: String(row.withdrawn_at) });
    else if (row.agreement_version === settings.version && row.agreement_text === text) consentMap.set(id, { state: "accepted", at: String(row.accepted_at) });
    else consentMap.set(id, { state: "outdated", at: String(row.accepted_at) });
  }
  return {
    settings,
    agreement: agreementText(settings),
    summaries: new Map(((summary.data ?? []) as MonitoringSummary[]).map((item) => [item.userId, item])),
    consents: consentMap,
    devices: (devices.data ?? []).map((row) => ({
      userId: String(row.user_id), browser: String(row.browser), os: String(row.os), type: String(row.device_type),
      screen: (row.screen_size as string | null) ?? null, firstSeen: String(row.first_seen_at), lastSeen: String(row.last_seen_at),
    })),
    computers: (computerRows.data ?? []).map((row) => ({
      id: String(row.id), userId: String(row.user_id), computer: (row.computer as string | null) ?? null,
      createdAt: String(row.created_at), lastSeen: (row.last_seen_at as string | null) ?? null,
      version: "agent_version" in row && row.agent_version != null ? Number(row.agent_version) : null,
    })),
  };
});

export type ActivityBlock = { start: string; end: string; state: ActivityState; page: string; minutes: number };
export type ActivityChange = { id: string; at: string; action: string; entity: string };
export type DesktopUse = { id: string; start: string; end: string; app: string; title: string | null; website: string | null; seconds: number };
export type DesktopTotal = { name: string; seconds: number };

function totals(items: DesktopUse[], key: (item: DesktopUse) => string | null): DesktopTotal[] {
  const sums = new Map<string, number>();
  for (const item of items) {
    const name = key(item);
    if (name) sums.set(name, (sums.get(name) ?? 0) + item.seconds);
  }
  return [...sums].map(([name, seconds]) => ({ name, seconds })).sort((a, b) => b.seconds - a.seconds);
}

function desktopUse(row: Record<string, unknown>): DesktopUse {
  return {
    id: String(row.id), start: String(row.started_at), end: String(row.ended_at), app: String(row.app),
    title: (row.title as string | null) ?? null, website: (row.website as string | null) ?? null, seconds: Number(row.seconds),
  };
}

export async function loadMonitoringDay(userId: string, day: string) {
  const access = await monitoringAdmin();
  if (!access) return null;
  const { db, admin } = access;
  if (!(await logMonitoringView(db, admin.id, userId, "activity", day))) return null;
  const [from, to] = dayRange(day);
  const [rows, desktopRows] = await Promise.all([
    all((a, b) => db.from("staff_activity_minutes").select("minute, state, page").eq("user_id", userId).gte("minute", from).lt("minute", to).order("minute").range(a, b), 2000),
    all((a, b) => db.from("staff_desktop_activity").select("id, started_at, ended_at, app, title, website, seconds").eq("user_id", userId).gte("started_at", from).lt("started_at", to).order("started_at").order("id").range(a, b)),
  ]);
  if (!rows || !desktopRows) return null;

  const blocks: ActivityBlock[] = [];
  const usage = new Map<string, { page: string; active: number; idle: number; away: number }>();
  for (const row of rows) {
    const state = row.state as ActivityState;
    const at = Date.parse(row.minute);
    const used = usage.get(row.page) ?? { page: row.page, active: 0, idle: 0, away: 0 };
    used[state] += 1;
    usage.set(row.page, used);
    const last = blocks.at(-1);
    if (last && last.state === state && (state === "away" || last.page === row.page) && Date.parse(last.end) === at) {
      last.end = new Date(at + 60_000).toISOString();
      last.minutes += 1;
    } else {
      blocks.push({ start: new Date(at).toISOString(), end: new Date(at + 60_000).toISOString(), state, page: row.page, minutes: 1 });
    }
  }

  // Only changes made while monitoring was running for this person are shown.
  let changes: ActivityChange[] = [];
  if (rows.length) {
    const since = new Date(Date.parse(rows[0]!.minute)).toISOString();
    const until = new Date(Date.parse(rows.at(-1)!.minute) + 60_000).toISOString();
    const session = await createClient();
    const audit = await session
      .from("audit_logs")
      .select("id, action, entity_type, created_at")
      .eq("actor_id", userId)
      .neq("entity_type", "notifications")
      .gte("created_at", since)
      .lt("created_at", until)
      .order("created_at", { ascending: false })
      .limit(200);
    changes = (audit.data ?? []).map((row) => ({ id: String(row.id), at: String(row.created_at), action: String(row.action), entity: String(row.entity_type) }));
  }

  const desktop = desktopRows.map(desktopUse);
  return {
    blocks,
    usage: [...usage.values()].sort((a, b) => b.active + b.idle - (a.active + a.idle)),
    changes,
    desktop,
    apps: totals(desktop, (item) => item.app),
    sites: totals(desktop, (item) => item.website),
  };
}

/** Desktop use per person for the Device & Apps overview. */
export async function loadDesktopOverview(day: string) {
  const access = await monitoringAdmin();
  if (!access) return new Map<string, { apps: DesktopTotal[]; sites: DesktopTotal[] }>();
  const [from, to] = dayRange(day);
  const rows = await all((a, b) => access.db.from("staff_desktop_activity").select("id, user_id, started_at, ended_at, app, title, website, seconds")
    .gte("started_at", from).lt("started_at", to).order("started_at").order("id").range(a, b), 20_000);
  const grouped = new Map<string, DesktopUse[]>();
  for (const row of rows ?? []) {
    const id = String(row.user_id);
    const list = grouped.get(id) ?? [];
    list.push(desktopUse(row));
    grouped.set(id, list);
  }
  return new Map([...grouped].map(([id, items]) => [id, { apps: totals(items, (item) => item.app), sites: totals(items, (item) => item.website) }]));
}

export type ScreenshotItem = { id: string; userId: string; at: string; surface: ScreenSurface; page: string | null };

export async function loadScreenshots(day: string, userId: string) {
  const access = await monitoringAdmin();
  if (!access) return null;
  const [from, to] = dayRange(day);
  const { data, error } = await access.db
    .from("staff_monitoring_screenshots")
    .select("id, user_id, captured_at, surface, page")
    .eq("user_id", userId)
    .gte("captured_at", from)
    .lt("captured_at", to)
    .order("captured_at", { ascending: false })
    .limit(400);
  if (error) return null;
  return (data ?? []).map((row): ScreenshotItem => ({
    id: String(row.id), userId: String(row.user_id), at: String(row.captured_at),
    surface: row.surface as ScreenSurface, page: (row.page as string | null) ?? null,
  }));
}

export type RecordingFrame = { id: string; at: string };

export async function loadRecordingFrames(day: string, userId: string) {
  const access = await monitoringAdmin();
  if (!access) return null;
  const [from, to] = dayRange(day);
  const rows = await all((start, end) => access.db
    .from("staff_monitoring_screenshots")
    .select("id, captured_at")
    .eq("user_id", userId)
    .gte("captured_at", from)
    .lt("captured_at", to)
    .order("captured_at")
    .order("id")
    .range(start, end), 20_000);
  if (!rows) return null;
  return rows.map((row): RecordingFrame => ({ id: String(row.id), at: String(row.captured_at) }));
}

export type HistoryDay = { userId: string; day: string; active: number; minutes: number; screenshots: number; desktopSeconds: number };

export async function loadMonitoringHistory(userId: string | null, limit = 200) {
  const access = await monitoringAdmin();
  if (!access) return null;
  const { data, error } = await access.db.rpc("staff_monitoring_history", { person: userId, max_rows: Math.min(Math.max(limit, 1), 5000) });
  if (error) return null;
  return (data ?? []) as HistoryDay[];
}

export async function loadConsentHistory(userId: string) {
  const access = await monitoringAdmin();
  if (!access) return [];
  const { data } = await access.db.from("staff_monitoring_consents").select("id, agreement_version, accepted_at, withdrawn_at").eq("user_id", userId).order("accepted_at", { ascending: false }).limit(20);
  return (data ?? []).map((row) => ({ id: String(row.id), version: Number(row.agreement_version), acceptedAt: String(row.accepted_at), closedAt: (row.withdrawn_at as string | null) ?? null }));
}

async function adminNames(db: Db, ids: unknown[]) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  const admins = unique.length ? await db.from("profiles").select("id, first_name, last_name").in("id", unique) : { data: [] };
  return new Map((admins.data ?? []).map((row) => [String(row.id), [row.first_name, row.last_name].filter(Boolean).join(" ") || "Admin"]));
}

export async function loadMonitoringViews(userId?: string) {
  const access = await monitoringAdmin();
  if (!access) return [];
  let query = access.db.from("staff_monitoring_views").select("id, admin_id, user_id, kind, work_date, viewed_at").order("viewed_at", { ascending: false }).limit(userId ? 20 : 50);
  if (userId) query = query.eq("user_id", userId);
  const { data } = await query;
  const names = await adminNames(access.db, (data ?? []).map((row) => row.admin_id));
  return (data ?? []).map((row) => ({
    id: String(row.id), admin: names.get(String(row.admin_id)) ?? "Admin", userId: String(row.user_id),
    kind: String(row.kind), day: String(row.work_date), at: String(row.viewed_at),
  }));
}

export async function loadMonitoringDeletions() {
  const access = await monitoringAdmin();
  if (!access) return [];
  const { data } = await access.db.from("staff_monitoring_deletions").select("id, admin_id, user_id, everyone, scope, from_date, to_date, deleted_at").order("deleted_at", { ascending: false }).limit(30);
  const names = await adminNames(access.db, (data ?? []).map((row) => row.admin_id));
  return (data ?? []).map((row) => ({
    id: String(row.id), admin: names.get(String(row.admin_id)) ?? "Admin", userId: (row.user_id as string | null) ?? null, everyone: Boolean(row.everyone),
    scope: String(row.scope), from: String(row.from_date), to: String(row.to_date), at: String(row.deleted_at),
  }));
}
