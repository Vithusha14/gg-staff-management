import { monitoringDate } from "@/lib/monitoring/policy";
import { deviceKeyHash, guarded, hasCurrentConsent, loadMonitoringSettings, monitoringJson, monitoringPerson, saveMonitoringRecording, workState } from "@/lib/monitoring/server";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_BYTES = 400_000;
const TABLE = "staff_live_sessions";

/** Latest full-screen frame from GG Work Monitor, used while an admin is watching live. */
export async function POST(request: Request) {
  const key = /^Bearer ([A-Za-z0-9_-]{40,64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!key) return monitoringJson({ error: "Not allowed." }, 401);
  const db = createAdminClient();
  if (!db) return monitoringJson({ error: "Not available." }, 503);
  const hidden = new URL(request.url).searchParams.get("hidden") === "1";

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

    const now = new Date().toISOString();
    const fresh = new Date(Date.now() - 60_000).toISOString();
    if (hidden) {
      await db.from(TABLE).update({ hidden: true, frame: null, relay: true, sharer_seen_at: now }).eq("user_id", userId).gte("viewer_seen_at", fresh);
      return monitoringJson({ saved: true });
    }

    if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return monitoringJson({ error: "Screen frame is too large." }, 413);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length < 100 || bytes.length > MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      return monitoringJson({ error: "Invalid screen frame." }, 400);
    }
    const frame = Buffer.from(bytes).toString("base64");
    if (frame.length > 400_000) return monitoringJson({ error: "Screen frame is too large." }, 413);
    const updated = await db.from(TABLE).update({ hidden: false, frame, relay: true, sharer_seen_at: now }).eq("user_id", userId).gte("viewer_seen_at", fresh);
    if (updated.error) return monitoringJson({ error: "Live screen could not be updated." }, 503);
    const saved = await saveMonitoringRecording(db, userId, bytes);
    if (!saved.ok) return monitoringJson({ saved: true });
    return monitoringJson({ saved: true });
  });
}
