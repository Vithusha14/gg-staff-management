import { randomUUID } from "node:crypto";
import { isPrivatePage, monitoringDate, monitoringPage } from "@/lib/monitoring/policy";
import { SCREENSHOT_BUCKET, getMonitoringStatus, logMonitoringView, monitoringAdmin, monitoringJson, withMonitoredUser } from "@/lib/monitoring/server";

const MAX_BYTES = 2 * 1024 * 1024;

export async function POST(request: Request) {
  return withMonitoredUser(request, async (db, profile) => {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return monitoringJson({ error: "Screenshot is too large." }, 413);
    if (request.headers.get("content-type") !== "image/jpeg") return monitoringJson({ error: "Invalid screenshot." }, 400);
    const status = await getMonitoringStatus(db, profile);
    if (status.state !== "agreed" || status.paused || !status.settings.screenshotsEnabled) return monitoringJson({ saved: false, status });

    const params = new URL(request.url).searchParams;
    const [path = "", query = ""] = (params.get("page") ?? "").split("?");
    const validPage = path.startsWith("/") ? monitoringPage(path, query) : null;
    if (validPage && isPrivatePage(path)) return monitoringJson({ saved: false, status });
    const surface = ["monitor", "window", "browser"].includes(params.get("surface") ?? "") ? params.get("surface")! : "unknown";

    const last = await db.from("staff_monitoring_screenshots").select("captured_at").eq("user_id", profile.id).order("captured_at", { ascending: false }).limit(1).maybeSingle();
    if (last.error) return monitoringJson({ error: "Screenshot could not be saved." }, 500);
    const gap = status.settings.screenshotMinutes * 60_000 - 45_000;
    if (last.data && Date.now() - Date.parse(String(last.data.captured_at)) < gap) return monitoringJson({ saved: false, status });

    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > MAX_BYTES) return monitoringJson({ error: "Screenshot is too large." }, 413);
    if (bytes.length < 100 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return monitoringJson({ error: "Invalid screenshot." }, 400);

    const storagePath = `${profile.id}/${monitoringDate()}/${randomUUID()}.jpg`;
    const bucket = db.storage.from(SCREENSHOT_BUCKET);
    const upload = await bucket.upload(storagePath, bytes, { contentType: "image/jpeg", upsert: false });
    if (upload.error) return monitoringJson({ error: "Screenshot could not be saved." }, 500);
    const saved = await db.from("staff_monitoring_screenshots").insert({ user_id: profile.id, storage_path: storagePath, surface, page: validPage });
    if (saved.error) {
      await bucket.remove([storagePath]);
      return monitoringJson({ error: "Screenshot could not be saved." }, 500);
    }
    return monitoringJson({ saved: true, status });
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
  const [logged, file] = await Promise.all([
    logMonitoringView(db, admin.id, String(row.data.user_id), "screenshots", day),
    db.storage.from(SCREENSHOT_BUCKET).download(String(row.data.storage_path)),
  ]);
  if (!logged) return monitoringJson({ error: "Screenshot could not be opened." }, 500);
  if (file.error || !file.data) return monitoringJson({ error: "Not found." }, 404);
  return new Response(file.data, {
    headers: {
      "Content-Type": "image/jpeg",
      // Screenshots never change, so the admin's browser may reuse them briefly while pages refresh.
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
