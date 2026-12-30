import { monitoringDate } from "@/lib/monitoring/policy";
import { deviceKeyHash, guarded, hasCurrentConsent, loadMonitoringSettings, monitoringJson, monitoringPerson, saveMonitoringRecording, workState } from "@/lib/monitoring/server";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_BYTES = 2 * 1024 * 1024;

/** Screenshot uploaded by the GG Work Monitor installed on a staff member's computer. */
export async function POST(request: Request) {
  const key = /^Bearer ([A-Za-z0-9_-]{40,64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!key) return monitoringJson({ error: "Not allowed." }, 401);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return monitoringJson({ error: "Screenshot is too large." }, 413);
  if (request.headers.get("content-type") !== "image/jpeg") return monitoringJson({ error: "Invalid screenshot." }, 400);
  const db = createAdminClient();
  if (!db) return monitoringJson({ error: "Not available." }, 503);

  return guarded(async () => {
    const device = await db.from("staff_monitor_devices").select("id, user_id, revoked_at").eq("token_hash", deviceKeyHash(key)).maybeSingle();
    if (device.error) return monitoringJson({ error: "Not available." }, 503);
    if (!device.data || device.data.revoked_at) return monitoringJson({ saved: false, removed: true }, 401);
    const userId = String(device.data.user_id);
    const [settings, person] = await Promise.all([loadMonitoringSettings(db), monitoringPerson(db, userId)]);
    if (!person || !settings?.enabled || !settings.screenshotsEnabled) return monitoringJson({ saved: false });
    const [acceptedAt, work, portal] = await Promise.all([
      hasCurrentConsent(db, userId, settings),
      workState(db, person, settings),
      db.from("staff_activity_minutes").select("minute").eq("user_id", userId).gte("minute", new Date(`${monitoringDate()}T00:00:00+05:30`).toISOString()).limit(1).maybeSingle(),
    ]);
    if (!acceptedAt || work.paused) return monitoringJson({ saved: false });
    if (portal.error) return monitoringJson({ error: "Not available." }, 503);
    if (!work.checkedIn && !portal.data) return monitoringJson({ saved: false });

    const saved = await saveMonitoringRecording(db, userId, new Uint8Array(await request.arrayBuffer()));
    if (!saved.ok) return monitoringJson({ error: saved.error }, saved.status);
    return monitoringJson({ saved: saved.saved });
  });
}
