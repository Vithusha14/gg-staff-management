import { z } from "zod";
import { loadIceConfig } from "@/lib/connect/ice";
import { LIVE_TIMEOUT_MS, MONITORING_UPDATE, desktopConnected, monitoringDate } from "@/lib/monitoring/policy";
import {
  MonitoringUnavailable, endLiveView, getMonitoringStatus, guarded, loadMonitoringSettings, logMonitoringView,
  missingSetup, monitoringAdmin, monitoringJson, monitoringPerson, sameOrigin, withMonitoredUser, type Db,
} from "@/lib/monitoring/server";

const id = z.guid();
const sdp = z.string().min(20).max(20_000);
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("watch"), userId: id }),
  z.object({ action: z.literal("view"), id, relay: z.boolean().optional() }),
  z.object({ action: z.literal("answer"), id, sdp }),
  z.object({ action: z.literal("stop"), id }),
  z.object({ action: z.literal("sync"), hidden: z.boolean(), surface: z.enum(["monitor", "window", "browser", "unknown"]).optional() }),
  z.object({ action: z.literal("offer"), id, sdp }),
  z.object({ action: z.literal("frame"), frame: z.string().min(100).max(400_000).regex(/^\/9j\/[A-Za-z0-9+/=]+$/) }),
  z.object({ action: z.literal("end") }),
]);

const TABLE = "staff_live_sessions";
const fresh = () => new Date(Date.now() - LIVE_TIMEOUT_MS).toISOString();

async function canWatch(db: Db, userId: string): Promise<string | null> {
  const person = await monitoringPerson(db, userId);
  if (!person) return "This staff member can't be viewed.";
  const status = await getMonitoringStatus(db, person);
  if (status.state === "off") return (await loadMonitoringSettings(db)) ? "Monitoring is turned off." : `Live view setup is not finished yet. Run the ${MONITORING_UPDATE} database update.`;
  if (status.state === "consent") return "This staff member hasn't accepted the current monitoring agreement.";
  if (!status.settings.screenshotsEnabled) return "Live screen view is turned off.";
  if (!status.settings.desktopEnabled) return "Windows monitoring is turned off.";
  if (status.paused) return `Monitoring is paused for this staff member: ${status.paused.replace(/^You are /, "").replace(/^You have /, "")}`;
  const selected = await db.from("staff_monitor_devices").select("last_seen_at, agent_version").eq("user_id", userId).is("revoked_at", null).order("last_seen_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  const computer = selected.error
    ? await db.from("staff_monitor_devices").select("last_seen_at").eq("user_id", userId).is("revoked_at", null).order("last_seen_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle()
    : selected;
  if (computer.error) throw new MonitoringUnavailable("computer");
  if (computer.data && desktopConnected(computer.data.last_seen_at ? String(computer.data.last_seen_at) : null)) {
    if ("agent_version" in computer.data && computer.data.agent_version != null && Number(computer.data.agent_version) < 4) {
      return "This staff member needs to install the updated GG Work Monitor.";
    }
    return null;
  }
  const share = await db.from("staff_screen_shares").select("seen_at").eq("user_id", userId).maybeSingle();
  if (share.error) throw new MonitoringUnavailable("share");
  if (share.data?.seen_at && Date.parse(String(share.data.seen_at)) > Date.now() - LIVE_TIMEOUT_MS) return null;
  return "GG Work Monitor is not connected right now.";
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return monitoringJson({ error: "Request blocked." }, 403);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return monitoringJson({ error: "Invalid request." }, 400);
  const body = parsed.data;

  if (body.action === "end") {
    return withMonitoredUser(request, async (db, profile) => {
      await endLiveView(db, profile.id);
      return monitoringJson({ ok: true });
    });
  }

  if (body.action === "frame") {
    // Only fills sessions the regular sync check has just confirmed.
    return withMonitoredUser(request, async (db, profile) => {
      const confirmed = new Date(Date.now() - 20_000).toISOString();
      await db.from(TABLE).update({ frame: body.frame })
        .eq("user_id", profile.id).eq("relay", true).eq("hidden", false).gte("sharer_seen_at", confirmed).gte("viewer_seen_at", fresh());
      return monitoringJson({ ok: true });
    });
  }

  if (body.action === "sync" || body.action === "offer") {
    return withMonitoredUser(request, async (db, profile) => {
      const status = await getMonitoringStatus(db, profile);
      if (status.state !== "agreed" || status.paused || !status.settings.screenshotsEnabled) {
        await endLiveView(db, profile.id);
        return monitoringJson({ sessions: [], off: true, status });
      }
      const now = new Date().toISOString();
      if (body.action === "offer") {
        const { data } = await db.from(TABLE).update({ offer: body.sdp, sharer_seen_at: now })
          .eq("id", body.id).eq("user_id", profile.id).is("offer", null).select("id");
        return monitoringJson({ ok: Boolean(data?.length) });
      }
      const [share, sessionsResult] = await Promise.all([
        db.from("staff_screen_shares").upsert({ user_id: profile.id, surface: body.surface ?? "unknown", seen_at: now }, { onConflict: "user_id" }),
        db.from(TABLE).update({ sharer_seen_at: now, hidden: body.hidden, ...(body.hidden ? { frame: null } : {}) })
          .eq("user_id", profile.id).gte("viewer_seen_at", fresh()).select("id, offer, answer, relay"),
      ]);
      if (share.error || sessionsResult.error) throw new MonitoringUnavailable("live");
      const sessions = (sessionsResult.data ?? []).map((row) => ({
        id: String(row.id), offered: Boolean(row.offer), answer: (row.answer as string | null) ?? null, relay: Boolean(row.relay),
      }));
      return monitoringJson({ sessions, iceServers: sessions.some((item) => !item.offered && !item.relay) ? (await loadIceConfig()).iceServers : undefined });
    });
  }

  const access = await monitoringAdmin();
  if (!access) return monitoringJson({ error: "Not available." }, 403);
  const { db, admin } = access;

  return guarded(async () => {
    if (body.action === "watch") {
      const blocked = await canWatch(db, body.userId);
      if (blocked) return monitoringJson({ error: blocked }, 409);
      await Promise.all([
        db.from(TABLE).delete().eq("user_id", body.userId).eq("admin_id", admin.id),
        db.from(TABLE).delete().lt("viewer_seen_at", fresh()),
      ]);
      const row = await db.from(TABLE).insert({ user_id: body.userId, admin_id: admin.id, relay: true }).select("id").maybeSingle();
      if (row.error || !row.data) {
        return monitoringJson({ error: missingSetup(row.error) ? `Live view setup is not finished yet. Run the ${MONITORING_UPDATE} database update.` : "Live view could not be started. Try again." }, 503);
      }
      if (!(await logMonitoringView(db, admin.id, body.userId, "live", monitoringDate()))) {
        await db.from(TABLE).delete().eq("id", row.data.id);
        return monitoringJson({ error: "Live view could not be started." }, 500);
      }
      return monitoringJson({ id: String(row.data.id), relay: true, iceServers: [] });
    }

    if (body.action === "stop") {
      await db.from(TABLE).delete().eq("id", body.id).eq("admin_id", admin.id);
      return monitoringJson({ ok: true });
    }

    const update = {
      viewer_seen_at: new Date().toISOString(),
      ...(body.action === "answer" ? { answer: body.sdp } : {}),
      ...(body.action === "view" && body.relay ? { relay: true } : {}),
    };
    const { data, error } = await db.from(TABLE).update(update)
      .eq("id", body.id).eq("admin_id", admin.id).select("offer, answer, hidden, relay, frame, sharer_seen_at").maybeSingle();
    if (error) throw new MonitoringUnavailable("live");
    if (!data) return monitoringJson({ ended: true });
    if (data.sharer_seen_at && Date.now() - Date.parse(String(data.sharer_seen_at)) > LIVE_TIMEOUT_MS) {
      await db.from(TABLE).delete().eq("id", body.id);
      return monitoringJson({ ended: true });
    }
    return monitoringJson({
      offer: data.answer || data.relay ? null : data.offer,
      hidden: Boolean(data.hidden),
      frame: data.relay && !data.hidden ? data.frame : null,
    });
  });
}
