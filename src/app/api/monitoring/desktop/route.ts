import { z } from "zod";
import { cleanDesktopItem, monitoringDate } from "@/lib/monitoring/policy";
import { deviceKeyHash, guarded, hasCurrentConsent, loadMonitoringSettings, monitoringJson, monitoringPerson, workState } from "@/lib/monitoring/server";
import { createAdminClient } from "@/lib/supabase/admin";

const input = z.object({
  computer: z.string().max(80).nullish(),
  items: z.array(z.object({
    app: z.string().max(200),
    title: z.string().max(400).nullish(),
    website: z.string().max(400).nullish(),
    seconds: z.number().int().min(1).max(600),
    ago: z.number().int().min(0).max(3_600),
  })).max(60).default([]),
});

const paused = (reason: string, retry = 30) => monitoringJson({ active: false, reason, retry });

/** Called by the GG Work Monitor installed on a staff member's computer. */
export async function POST(request: Request) {
  const key = /^Bearer ([A-Za-z0-9_-]{40,64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!key) return monitoringJson({ error: "Not allowed." }, 401);
  if (Number(request.headers.get("content-length") ?? 0) > 64_000) return monitoringJson({ error: "Too large." }, 413);
  const db = createAdminClient();
  if (!db) return monitoringJson({ error: "Not available." }, 503);

  return guarded(async () => {
    const device = await db.from("staff_monitor_devices").select("id, user_id, revoked_at, computer").eq("token_hash", deviceKeyHash(key)).maybeSingle();
    if (device.error) return monitoringJson({ error: "Not available." }, 503);
    if (!device.data || device.data.revoked_at) return monitoringJson({ removed: true, active: false, reason: "Removed", retry: 60 });
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return monitoringJson({ error: "Invalid activity." }, 400);
    const userId = String(device.data.user_id);
    const computer = parsed.data.computer?.replace(/[^\w .-]/g, "").slice(0, 80) || (device.data.computer as string | null);

    const [, settings, person] = await Promise.all([
      db.from("staff_monitor_devices").update({ last_seen_at: new Date().toISOString(), computer }).eq("id", device.data.id),
      loadMonitoringSettings(db),
      monitoringPerson(db, userId),
    ]);
    if (!person) return paused("Monitoring is off for this account", 120);
    if (!settings?.enabled || !settings.desktopEnabled) return paused("Monitoring is off", 120);
    const [acceptedAt, work, portal] = await Promise.all([
      hasCurrentConsent(db, userId, settings),
      workState(db, person, settings),
      db.from("staff_activity_minutes").select("minute").eq("user_id", userId).gte("minute", new Date(`${monitoringDate()}T00:00:00+05:30`).toISOString()).limit(1).maybeSingle(),
    ]);
    if (!acceptedAt) return paused("Accept the monitoring agreement in the portal", 60);
    if (work.paused) return paused(work.paused, 30);
    if (portal.error) return monitoringJson({ error: "Not available." }, 503);
    // Starts once the portal is opened today and keeps going until check-out.
    if (!work.checkedIn && !portal.data) return paused("Waiting for the portal to open", 30);

    const acceptedAgo = Math.floor((Date.now() - Date.parse(acceptedAt)) / 1000);
    const items = parsed.data.items
      .filter((item) => item.ago <= 180)
      .sort((a, b) => b.ago - a.ago)
      .flatMap((item) => {
        const seconds = Math.min(item.seconds, acceptedAgo - item.ago);
        const clean = cleanDesktopItem(item);
        return clean && seconds >= 1 ? [{ ...clean, seconds, ago: item.ago }] : [];
      });
    if (items.length) {
      const { error } = await db.rpc("staff_desktop_record", { person: userId, device: device.data.id, items });
      if (error) {
        console.error("Desktop activity could not be saved.", error.code ?? "unknown");
        return monitoringJson({ error: "Activity could not be saved." }, 503);
      }
    }
    return monitoringJson({ active: true, reason: "Recording", retry: 30 });
  });
}
