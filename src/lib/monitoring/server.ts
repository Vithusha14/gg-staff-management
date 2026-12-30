import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/server";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import {
  BREAK_STATUSES, LIVE_TIMEOUT_MS, MONITORED_ROLES, agreementText, isPrivatePage, monitoringDate, monitoringPage, withinWorkHours,
  type MonitoringSettings, type MonitoringStatus,
} from "@/lib/monitoring/policy";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasDelegationContext } from "@/lib/supabase/impersonation";

export const SCREENSHOT_BUCKET = "staff-monitoring-screenshots";
export type Db = NonNullable<ReturnType<typeof createAdminClient>>;
type Person = Pick<AuthenticatedProfile, "id" | "role" | "employmentStatus" | "mustChangePassword">;

export class MonitoringUnavailable extends Error {}

export function monitoringJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function isMonitoredRole(profile: Person) {
  return MONITORED_ROLES.includes(profile.role) && !profile.mustChangePassword;
}

export function missingSetup(error: { code?: string } | null | undefined) {
  return error?.code === "PGRST205" || error?.code === "42P01" || error?.code === "PGRST204" || error?.code === "42703" || error?.code === "PGRST202";
}

export async function loadMonitoringSettings(db: Db): Promise<MonitoringSettings | null> {
  const { data, error } = await db.from("staff_monitoring_settings").select("*").eq("id", true).maybeSingle();
  if (error && !missingSetup(error)) throw new MonitoringUnavailable("settings");
  if (error || !data) return null;
  // Live view, computer activity and history all need the v2 update.
  if (!("follow_shift" in data)) return null;
  const time = (value: unknown) => String(value).slice(0, 5);
  return {
    enabled: Boolean(data.enabled),
    version: Number(data.agreement_version),
    weekdayStart: time(data.weekday_start),
    weekdayEnd: time(data.weekday_end),
    saturdayEnabled: Boolean(data.saturday_enabled),
    saturdayStart: time(data.saturday_start),
    saturdayEnd: time(data.saturday_end),
    screenshotsEnabled: Boolean(data.screenshots_enabled),
    screenshotMinutes: Number(data.screenshot_minutes),
    followShift: Boolean(data.follow_shift),
    desktopEnabled: Boolean(data.desktop_enabled),
  };
}

export function agreementSource(settings: MonitoringSettings) {
  return agreementText(settings).join("\n\n");
}

/** Why monitoring is paused for this person now, and whether they are checked in today. */
export async function workState(db: Db, profile: Person, settings: MonitoringSettings) {
  if (profile.employmentStatus !== "active") return { paused: "You are on leave.", checkedIn: false };
  const now = new Date();
  if (!withinWorkHours(settings, now)) return { paused: "Outside working hours.", checkedIn: false };
  const today = monitoringDate(now);
  const dayStart = Date.parse(`${today}T00:00:00+05:30`);
  const [daily, attendance, presence, leave] = await Promise.all([
    db.from("staff_daily_attendance").select("check_in_at, check_out_at").eq("user_id", profile.id).eq("work_date", today).limit(1).maybeSingle(),
    db.from("attendance").select("check_in_at, check_out_at").eq("employee_id", profile.id).eq("work_date", today).limit(1).maybeSingle(),
    db.from("staff_presence").select("work_status, updated_at").eq("user_id", profile.id).maybeSingle(),
    db.from("leave_requests").select("employee_id").eq("employee_id", profile.id).eq("status", "approved").lte("start_date", today).gte("end_date", today).limit(1).maybeSingle(),
  ]);
  if (daily.error || attendance.error || presence.error) throw new MonitoringUnavailable("attendance");
  const checkedIn = Boolean(daily.data || attendance.data);
  if (daily.data?.check_out_at || attendance.data?.check_out_at) return { paused: "You have checked out for today.", checkedIn };
  const status = String(presence.data?.work_status ?? "");
  if (BREAK_STATUSES.includes(status) && Date.parse(String(presence.data?.updated_at)) >= dayStart) {
    return { paused: status === "checked_out" ? "You have checked out for today." : "You are on a break.", checkedIn };
  }
  if (leave.data && !checkedIn) return { paused: "You are on leave.", checkedIn };
  return { paused: null, checkedIn };
}

export async function hasCurrentConsent(db: Db, userId: string, settings: MonitoringSettings) {
  const { data, error } = await db
    .from("staff_monitoring_consents")
    .select("accepted_at, agreement_text")
    .eq("user_id", userId)
    .eq("agreement_version", settings.version)
    .is("withdrawn_at", null)
    .maybeSingle();
  if (error) throw new MonitoringUnavailable("consent");
  return data && data.agreement_text === agreementSource(settings) ? String(data.accepted_at) : null;
}

export async function getMonitoringStatus(db: Db, profile: Person): Promise<MonitoringStatus> {
  if (!isMonitoredRole(profile)) return { state: "off" };
  const settings = await loadMonitoringSettings(db);
  if (!settings?.enabled) return { state: "off" };
  const [acceptedAt, work, share] = await Promise.all([
    hasCurrentConsent(db, profile.id, settings),
    workState(db, profile, settings),
    db.from("staff_screen_shares").select("seen_at").eq("user_id", profile.id).maybeSingle(),
  ]);
  const agreement = agreementText(settings);
  if (!acceptedAt) return { state: "consent", userId: profile.id, settings, agreement };
  const sharing = Boolean(share.data && Date.parse(String(share.data.seen_at)) > Date.now() - LIVE_TIMEOUT_MS);
  return { state: "agreed", userId: profile.id, settings, agreement, acceptedAt, paused: work.paused, sharing };
}

export async function monitoringPerson(db: Db, userId: string): Promise<Person | null> {
  const { data, error } = await db.from("profiles").select("id, role, employment_status").eq("id", userId).maybeSingle();
  if (error) throw new MonitoringUnavailable("profile");
  if (!data) return null;
  const person = { id: String(data.id), role: data.role, employmentStatus: data.employment_status, mustChangePassword: false } as Person;
  return isMonitoredRole(person) ? person : null;
}

export async function endLiveView(db: Db, userId: string) {
  await Promise.all([
    db.from("staff_live_sessions").delete().eq("user_id", userId),
    db.from("staff_screen_shares").delete().eq("user_id", userId),
  ]);
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return Boolean(origin && URL.canParse(origin) && new URL(origin).host === host);
}

export async function guarded(work: () => Promise<Response>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof MonitoringUnavailable) {
      console.error("Monitoring data unavailable.", error.message);
      return monitoringJson({ error: "Monitoring is temporarily unavailable. Try again." }, 503);
    }
    throw error;
  }
}

/** Signed-in employee, never during impersonation. */
export async function withMonitoredUser(request: Request, work: (db: Db, profile: AuthenticatedProfile) => Promise<Response>) {
  if (request.method !== "GET" && !sameOrigin(request)) return monitoringJson({ error: "Request blocked." }, 403);
  const [result, delegated] = await Promise.all([getCurrentProfile(), hasDelegationContext()]);
  if (result.status !== "authenticated" || !isMonitoredRole(result.profile) || delegated) {
    return request.method === "GET" ? monitoringJson({ state: "off" }) : monitoringJson({ error: "Not available." }, 403);
  }
  const db = createAdminClient();
  if (!db) return request.method === "GET" ? monitoringJson({ state: "off" }) : monitoringJson({ error: "Not available." }, 503);
  return guarded(() => work(db, result.profile));
}

/** Admin access to monitoring data. */
export async function monitoringAdmin() {
  const [result, delegated] = await Promise.all([getCurrentProfile(), hasDelegationContext()]);
  if (result.status !== "authenticated" || result.profile.role !== "admin" || result.profile.mustChangePassword || delegated) return null;
  const db = createAdminClient();
  return db ? { db, admin: result.profile } : null;
}

const pendingViews = new Map<string, Promise<boolean>>();

type ViewKind = "activity" | "screenshots" | "live";

export function logMonitoringView(db: Db, adminId: string, userId: string, kind: ViewKind, workDate: string) {
  const key = `${adminId}:${userId}:${kind}:${workDate}`;
  let pending = pendingViews.get(key);
  if (!pending) {
    pending = writeMonitoringView(db, adminId, userId, kind, workDate).finally(() => pendingViews.delete(key));
    pendingViews.set(key, pending);
  }
  return pending;
}

async function writeMonitoringView(db: Db, adminId: string, userId: string, kind: ViewKind, workDate: string) {
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const recent = await db
    .from("staff_monitoring_views")
    .select("id")
    .eq("admin_id", adminId)
    .eq("user_id", userId)
    .eq("kind", kind)
    .eq("work_date", workDate)
    .gte("viewed_at", since)
    .limit(1)
    .maybeSingle();
  if (recent.error) return false;
  if (recent.data) return true;
  const { error } = await db.from("staff_monitoring_views").insert({ admin_id: adminId, user_id: userId, kind, work_date: workDate });
  return !error;
}

export function newDeviceKey() {
  const key = randomBytes(32).toString("base64url");
  return { key, hash: deviceKeyHash(key) };
}

export function deviceKeyHash(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

const SCREENSHOT_MAX_BYTES = 2 * 1024 * 1024;

/** Saves one monitoring screenshot when the interval has passed. */
export async function saveMonitoringScreenshot(db: Db, userId: string, settings: MonitoringSettings, bytes: Uint8Array, surface: string, page: string | null) {
  if (bytes.length > SCREENSHOT_MAX_BYTES) return { ok: false as const, error: "Screenshot is too large.", status: 413 };
  if (bytes.length < 100 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { ok: false as const, error: "Invalid screenshot.", status: 400 };
  const last = await db.from("staff_monitoring_screenshots").select("captured_at").eq("user_id", userId).order("captured_at", { ascending: false }).limit(1).maybeSingle();
  if (last.error) return { ok: false as const, error: "Screenshot could not be saved.", status: 500 };
  const gap = settings.screenshotMinutes * 60_000 - 45_000;
  if (last.data && Date.now() - Date.parse(String(last.data.captured_at)) < gap) return { ok: true as const, saved: false };
  const storagePath = `${userId}/${monitoringDate()}/${randomUUID()}.jpg`;
  const bucket = db.storage.from(SCREENSHOT_BUCKET);
  const upload = await bucket.upload(storagePath, bytes, { contentType: "image/jpeg", upsert: false });
  if (upload.error) return { ok: false as const, error: "Screenshot could not be saved.", status: 500 };
  const saved = await db.from("staff_monitoring_screenshots").insert({ user_id: userId, storage_path: storagePath, surface, page });
  if (saved.error) {
    await bucket.remove([storagePath]);
    return { ok: false as const, error: "Screenshot could not be saved.", status: 500 };
  }
  return { ok: true as const, saved: true };
}

const RECORDING_GAP_MS = 4_000;

/** Saves a live-history frame, then folds it into that staff member's day video. */
export async function saveMonitoringRecording(db: Db, userId: string, bytes: Uint8Array) {
  if (bytes.length > SCREENSHOT_MAX_BYTES) return { ok: false as const, error: "Screen frame is too large.", status: 413 };
  if (bytes.length < 100 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { ok: false as const, error: "Invalid screen frame.", status: 400 };
  const { lastHistoryFrameAt, scheduleDayVideoFlush } = await import("@/lib/monitoring/video");
  const lastAt = await lastHistoryFrameAt(db, userId);
  if (lastAt && Date.now() - lastAt < RECORDING_GAP_MS) return { ok: true as const, saved: false };
  const storagePath = `${userId}/${monitoringDate()}/${randomUUID()}.jpg`;
  const bucket = db.storage.from(SCREENSHOT_BUCKET);
  const upload = await bucket.upload(storagePath, bytes, { contentType: "image/jpeg", upsert: false });
  if (upload.error) return { ok: false as const, error: "Screen recording could not be saved.", status: 500 };
  const saved = await db.from("staff_monitoring_screenshots").insert({ user_id: userId, storage_path: storagePath, surface: "monitor", page: null });
  if (saved.error) {
    await bucket.remove([storagePath]);
    return { ok: false as const, error: "Screen recording could not be saved.", status: 500 };
  }
  scheduleDayVideoFlush(db, userId);
  return { ok: true as const, saved: true };
}

export function screenshotPage(value: string | null) {
  const [path = "", query = ""] = (value ?? "").split("?");
  const validPage = path.startsWith("/") ? monitoringPage(path, query) : null;
  if (validPage && isPrivatePage(path)) return { private: true as const, page: null };
  return { private: false as const, page: validPage };
}

/** Removes screenshots from storage and then their records. */
export async function removeScreenshots(db: Db, rows: { id: string; storage_path: string }[]) {
  if (!rows.length) return true;
  const removed = await db.storage.from(SCREENSHOT_BUCKET).remove(rows.map((row) => String(row.storage_path)));
  if (removed.error) return false;
  const deleted = await db.from("staff_monitoring_screenshots").delete().in("id", rows.map((row) => row.id));
  return !deleted.error;
}
