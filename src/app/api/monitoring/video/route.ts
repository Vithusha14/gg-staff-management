import { monitoringDate } from "@/lib/monitoring/policy";
import { logMonitoringView, monitoringAdmin, monitoringJson } from "@/lib/monitoring/server";
import { loadDayVideoFile, loadDayVideoInfo } from "@/lib/monitoring/video";

export const maxDuration = 300;

function parseQuery(request: Request) {
  const params = new URL(request.url).searchParams;
  const userId = params.get("userId") ?? "";
  const day = params.get("day") ?? monitoringDate();
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return { userId, day, info: params.get("info") === "1", download: params.get("download") === "1", params };
}

function ranged(bytes: Buffer, request: Request, download: boolean, name: string) {
  const size = bytes.length;
  const range = request.headers.get("range");
  const headers = new Headers({
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  if (download) headers.set("Content-Disposition", `attachment; filename="${name}"`);
  if (!range) {
    headers.set("Content-Length", String(size));
    return new Response(new Uint8Array(bytes), { status: 200, headers });
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const slice = bytes.subarray(start, Math.min(end, size - 1) + 1);
  headers.set("Content-Range", `bytes ${start}-${start + slice.length - 1}/${size}`);
  headers.set("Content-Length", String(slice.length));
  return new Response(new Uint8Array(slice), { status: 206, headers });
}

/** Admin-only saved live screen video for one staff member and day. */
export async function GET(request: Request) {
  const access = await monitoringAdmin();
  if (!access) return monitoringJson({ error: "Not available." }, 403);
  const query = parseQuery(request);
  if (!query) return monitoringJson({ error: "Not found." }, 404);
  if (!(await logMonitoringView(access.db, access.admin.id, query.userId, "screenshots", query.day))) {
    return monitoringJson({ error: "Screen video could not be opened." }, 500);
  }
  if (query.info) {
    const info = await loadDayVideoInfo(access.db, query.userId, query.day, true);
    if (info.error && !info.ready) return monitoringJson(info, info.setup ? 503 : 500);
    return monitoringJson(info);
  }
  const file = await loadDayVideoFile(access.db, query.userId, query.day);
  if (file.info.setup) return monitoringJson({ error: file.info.error }, 503);
  if (!file.bytes) return monitoringJson({ error: file.info.error ?? "No screen video saved for this day." }, file.info.error ? 500 : 404);
  const name = `staff-${query.day}-screen.mp4`;
  return ranged(file.bytes, request, query.download, name);
}
