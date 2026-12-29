import { z } from "zod";
import { describeDevice, isMonitoredPath } from "@/lib/monitoring/policy";
import { getMonitoringStatus, monitoringJson, withMonitoredUser } from "@/lib/monitoring/server";

const heartbeat = z.object({
  activity: z.enum(["active", "idle", "away"]),
  page: z.string().max(200).regex(/^\/[A-Za-z0-9/_.%-]+(\?tab=[A-Za-z0-9_-]{1,30})?$/),
  sharing: z.boolean(),
  screen: z.string().regex(/^\d{2,5}x\d{2,5}$/).nullable(),
});

export async function GET(request: Request) {
  return withMonitoredUser(request, async (db, profile) => monitoringJson(await getMonitoringStatus(db, profile)));
}

export async function POST(request: Request) {
  return withMonitoredUser(request, async (db, profile) => {
    const parsed = heartbeat.safeParse(await request.json().catch(() => null));
    if (!parsed.success || !isMonitoredPath(parsed.data.page.split("?")[0]!)) return monitoringJson({ error: "Invalid activity." }, 400);
    const status = await getMonitoringStatus(db, profile);
    if (status.state !== "agreed" || status.paused) return monitoringJson(status);
    const device = describeDevice(request.headers.get("user-agent") ?? "");
    const { error } = await db.rpc("staff_monitoring_heartbeat", {
      person: profile.id,
      activity: parsed.data.activity,
      page_path: parsed.data.page,
      sharing: status.settings.screenshotsEnabled && parsed.data.sharing,
      browser_name: device.browser,
      os_name: device.os,
      kind: device.deviceType,
      screen: parsed.data.screen,
    });
    if (error) console.error("Monitoring heartbeat failed.", error.code ?? "unknown");
    return monitoringJson(status);
  });
}
