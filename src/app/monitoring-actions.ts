"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { monitoringDate, type MonitoringSettings } from "@/lib/monitoring/policy";
import { agreementSource, loadMonitoringSettings, monitoringAdmin, removeScreenshots } from "@/lib/monitoring/server";
import { removeDayVideos } from "@/lib/monitoring/video";

type Outcome = { ok: boolean; message: string };

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const input = z
  .object({
    enabled: z.boolean(),
    followShift: z.boolean(),
    weekdayStart: time,
    weekdayEnd: time,
    saturdayEnabled: z.boolean(),
    saturdayStart: time,
    saturdayEnd: time,
    screenshotsEnabled: z.boolean(),
    screenshotMinutes: z.number().int().min(5).max(60),
    desktopEnabled: z.boolean(),
  })
  .refine((value) => value.weekdayEnd > value.weekdayStart && value.saturdayEnd > value.saturdayStart);

function refresh() {
  revalidatePath("/admin/staff/activity");
  revalidatePath("/admin/staff/monitoring/[id]", "page");
}

export async function saveMonitoringSettingsAction(value: Omit<MonitoringSettings, "version">): Promise<Outcome> {
  const access = await monitoringAdmin();
  if (!access) return { ok: false, message: "Only admins can change monitoring." };
  const parsed = input.safeParse(value);
  if (!parsed.success) return { ok: false, message: "Check the hours and the screenshot interval (5–60 minutes)." };
  const current = await loadMonitoringSettings(access.db).catch(() => null);
  if (!current) return { ok: false, message: "Monitoring settings could not be loaded. Refresh and try again." };
  const next: MonitoringSettings = { ...parsed.data, version: current.version };
  const changed = agreementSource(next) !== agreementSource(current);
  const { data, error } = await access.db
    .from("staff_monitoring_settings")
    .update({
      enabled: next.enabled,
      agreement_version: current.version + (changed ? 1 : 0),
      follow_shift: next.followShift,
      weekday_start: next.weekdayStart,
      weekday_end: next.weekdayEnd,
      saturday_enabled: next.saturdayEnabled,
      saturday_start: next.saturdayStart,
      saturday_end: next.saturdayEnd,
      screenshots_enabled: next.screenshotsEnabled,
      screenshot_minutes: next.screenshotMinutes,
      desktop_enabled: next.desktopEnabled,
      updated_by: access.admin.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", true)
    .eq("agreement_version", current.version)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "Monitoring settings could not be saved. Refresh and try again." };
  if (!next.enabled || !next.screenshotsEnabled || changed) {
    await Promise.all([
      access.db.from("staff_live_sessions").delete().not("id", "is", null),
      access.db.from("staff_screen_shares").delete().not("user_id", "is", null),
    ]);
  }
  refresh();
  if (!next.enabled) return { ok: true, message: "Monitoring is off." };
  return { ok: true, message: changed ? "Saved. Staff will be asked to accept the updated agreement." : "Monitoring is on. Staff are asked to accept the agreement." };
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});

const range = z.object({ userId: z.guid().nullable(), from: day, to: day }).refine((value) => value.from <= value.to);

export async function deleteMonitoringHistoryAction(value: { userId: string | null; from: string; to: string }): Promise<Outcome> {
  const access = await monitoringAdmin();
  if (!access) return { ok: false, message: "Only admins can delete monitoring history." };
  const parsed = range.safeParse(value);
  if (!parsed.success) return { ok: false, message: "Choose a valid date range." };
  const { db, admin } = access;
  const { userId, from, to } = parsed.data;
  const starts = new Date(`${from}T00:00:00+05:30`).toISOString();
  const ends = new Date(Date.parse(`${to}T00:00:00+05:30`) + 86_400_000).toISOString();

  for (let round = 0; round < 2000; round += 1) {
    let query = db.from("staff_monitoring_screenshots").select("id, storage_path").gte("captured_at", starts).lt("captured_at", ends).limit(200);
    if (userId) query = query.eq("user_id", userId);
    const { data, error } = await query;
    if (error || !(await removeScreenshots(db, data ?? []))) {
      refresh();
      return { ok: false, message: "Some screenshots could not be deleted. Try again." };
    }
    if (!data || data.length < 200) break;
  }

  if (!(await removeDayVideos(db, userId, from, to))) {
    refresh();
    return { ok: false, message: "Some screen videos could not be deleted. Try again." };
  }

  const { error } = await db.rpc("staff_monitoring_delete", { remover: admin.id, person: userId, from_day: from, to_day: to });
  refresh();
  if (error) {
    console.error("Monitoring history could not be deleted.", error.code ?? "unknown");
    return { ok: false, message: "History could not be fully deleted. Try again." };
  }
  return { ok: true, message: "Monitoring history deleted." };
}

export async function deleteScreenshotAction(id: string): Promise<Outcome> {
  const access = await monitoringAdmin();
  if (!access) return { ok: false, message: "Only admins can delete screenshots." };
  if (!z.guid().safeParse(id).success) return { ok: false, message: "Screenshot not found." };
  const { db, admin } = access;
  const { data, error } = await db.from("staff_monitoring_screenshots").select("id, user_id, storage_path, captured_at").eq("id", id).maybeSingle();
  if (error) return { ok: false, message: "Screenshot could not be deleted. Try again." };
  if (!data) {
    refresh();
    return { ok: true, message: "Screenshot already deleted." };
  }
  if (!(await removeScreenshots(db, [data]))) return { ok: false, message: "Screenshot could not be deleted. Try again." };
  const on = monitoringDate(new Date(String(data.captured_at)));
  await db.from("staff_monitoring_deletions").insert({ admin_id: admin.id, user_id: data.user_id, scope: "screenshot", from_date: on, to_date: on });
  refresh();
  return { ok: true, message: "Screenshot deleted." };
}

export async function removeMonitorDeviceAction(id: string): Promise<Outcome> {
  const access = await monitoringAdmin();
  if (!access) return { ok: false, message: "Only admins can remove a computer." };
  if (!z.guid().safeParse(id).success) return { ok: false, message: "Computer not found." };
  const { data, error } = await access.db.from("staff_monitor_devices").update({ revoked_at: new Date().toISOString() }).eq("id", id).is("revoked_at", null).select("id");
  if (error) return { ok: false, message: "Computer could not be removed. Try again." };
  refresh();
  return data?.length ? { ok: true, message: "Computer removed." } : { ok: true, message: "Computer already removed." };
}
