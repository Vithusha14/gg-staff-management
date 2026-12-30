import { monitoringDate } from "@/lib/monitoring/policy";
import { SCREENSHOT_BUCKET, getMonitoringStatus, logMonitoringView, monitoringAdmin, monitoringJson, saveMonitoringScreenshot, screenshotPage, withMonitoredUser } from "@/lib/monitoring/server";

const MAX_BYTES = 2 * 1024 * 1024;

export async function POST(request: Request) {
  return withMonitoredUser(request, async (db, profile) => {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return monitoringJson({ error: "Screenshot is too large." }, 413);
    if (request.headers.get("content-type") !== "image/jpeg") return monitoringJson({ error: "Invalid screenshot." }, 400);
    const status = await getMonitoringStatus(db, profile);
    if (status.state !== "agreed" || status.paused || !status.settings.screenshotsEnabled) return monitoringJson({ saved: false, status });

    const params = new URL(request.url).searchParams;
    const page = screenshotPage(params.get("page"));
    if (page.private) return monitoringJson({ saved: false, status });
    const surface = ["monitor", "window", "browser"].includes(params.get("surface") ?? "") ? params.get("surface")! : "unknown";
    const saved = await saveMonitoringScreenshot(db, profile.id, status.settings, new Uint8Array(await request.arrayBuffer()), surface, page.page);
    if (!saved.ok) return monitoringJson({ error: saved.error }, saved.status);
    return monitoringJson({ saved: saved.saved, status });
  });
}

/** Admin-only image. */
export async function GET(request: Request) {
  const access = await monitoringAdmin();
  if (!access) return monitoringJson({ error: "Not available." }, 403);
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return monitoringJson({ error: "Not found." }, 404);
  const { db, admin } = access;
  const row = await db.from("staff_monitoring_screenshots").select("user_id, storage_path, captured_at").eq("id", id).maybeSingle();
  if (row.error) return monitoringJson({ error: "Screenshot could not be opened." }, 503);
  if (!row.data) return monitoringJson({ error: "Not found." }, 404);
  const day = monitoringDate(new Date(String(row.data.captured_at)));
  const playback = new URL(request.url).searchParams.get("playback") === "1";
  const [logged, file] = await Promise.all([
    playback ? Promise.resolve(true) : logMonitoringView(db, admin.id, String(row.data.user_id), "screenshots", day),
    db.storage.from(SCREENSHOT_BUCKET).download(String(row.data.storage_path)),
  ]);
  if (!logged) return monitoringJson({ error: "Screenshot could not be opened." }, 500);
  if (file.error || !file.data) return monitoringJson({ error: "Not found." }, 404);
  return new Response(file.data, {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
