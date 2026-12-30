import { monitoringDate } from "@/lib/monitoring/policy";
import { loadRecordingFrames } from "@/lib/monitoring/admin";
import { logMonitoringView, monitoringAdmin, monitoringJson } from "@/lib/monitoring/server";

/** Admin-only list of one staff member's saved screen recording for a day. */
export async function GET(request: Request) {
  const access = await monitoringAdmin();
  if (!access) return monitoringJson({ error: "Not available." }, 403);
  const params = new URL(request.url).searchParams;
  const userId = params.get("userId") ?? "";
  const day = params.get("day") ?? monitoringDate();
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return monitoringJson({ error: "Not found." }, 404);
  const frames = await loadRecordingFrames(day, userId);
  if (!frames) return monitoringJson({ error: "Screen recording could not be loaded." }, 503);
  if (!(await logMonitoringView(access.db, access.admin.id, userId, "screenshots", day))) {
    return monitoringJson({ error: "Screen recording could not be loaded." }, 500);
  }
  return monitoringJson({ frames });
}
