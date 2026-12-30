import { getMonitoringStatus, monitoringJson, newDeviceKey, withMonitoredUser } from "@/lib/monitoring/server";
import { windowsAgentPackage } from "@/lib/monitoring/windows-agent";

const MAX_DEVICES = 3;

export async function GET(request: Request) {
  return withMonitoredUser(request, async (db, profile) => {
    const selected = await db.from("staff_monitor_devices").select("id, computer, created_at, last_seen_at, agent_version")
      .eq("user_id", profile.id).is("revoked_at", null).order("created_at", { ascending: false });
    const fallback = selected.error
      ? await db.from("staff_monitor_devices").select("id, computer, created_at, last_seen_at").eq("user_id", profile.id).is("revoked_at", null).order("created_at", { ascending: false })
      : selected;
    if (fallback.error) return monitoringJson({ devices: [] });
    return monitoringJson({
      devices: (fallback.data ?? []).map((row) => ({
        id: String(row.id),
        computer: row.computer,
        createdAt: row.created_at,
        lastSeen: row.last_seen_at,
        version: "agent_version" in row ? row.agent_version : null,
      })),
    });
  });
}

export async function POST(request: Request) {
  return withMonitoredUser(request, async (db, profile) => {
    const status = await getMonitoringStatus(db, profile);
    if (status.state !== "agreed" || !status.settings.desktopEnabled) return monitoringJson({ error: "Accept the monitoring agreement first." }, 409);
    const origin = new URL(request.headers.get("origin")!).origin;
    const { key, hash } = newDeviceKey();
    let pack: Buffer;
    try {
      pack = windowsAgentPackage(origin, key);
    } catch {
      return monitoringJson({ error: "GG Work Monitor can't be set up from this address." }, 400);
    }
    if (!origin.startsWith("https://") && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return monitoringJson({ error: "GG Work Monitor needs the secure portal address." }, 400);
    }
    const existing = await db.from("staff_monitor_devices").select("id").eq("user_id", profile.id).is("revoked_at", null).order("created_at", { ascending: false });
    if (existing.error) return monitoringJson({ error: "GG Work Monitor could not be prepared. Try again." }, 503);
    const stale = (existing.data ?? []).slice(MAX_DEVICES - 1).map((row) => row.id);
    if (stale.length) await db.from("staff_monitor_devices").update({ revoked_at: new Date().toISOString() }).in("id", stale);
    const { error } = await db.from("staff_monitor_devices").insert({ user_id: profile.id, token_hash: hash });
    if (error) return monitoringJson({ error: "GG Work Monitor could not be prepared. Try again." }, 503);
    return new Response(new Uint8Array(pack), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="GG-Work-Monitor.zip"',
        "Cache-Control": "no-store",
      },
    });
  });
}
