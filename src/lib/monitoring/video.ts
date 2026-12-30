import "server-only";

import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { after } from "next/server";
import { monitoringDate } from "@/lib/monitoring/policy";
import { removeScreenshots, SCREENSHOT_BUCKET, type Db } from "@/lib/monitoring/server";

export const VIDEO_BUCKET = "staff-monitoring-videos";
const FLUSH_BATCH = 24;
const BACKGROUND_MIN_FRAMES = 6;

type FrameRow = { id: string; storage_path: string; captured_at: string };
type VideoRow = {
  id: string;
  storage_path: string;
  frame_count: number;
  started_at: string | null;
  ended_at: string | null;
  last_frame_at: string | null;
  updated_at: string;
};

export type DayVideoInfo = {
  ready: boolean;
  pending: number;
  frameCount: number;
  startedAt: string | null;
  endedAt: string | null;
  updatedAt: string | null;
  setup: boolean;
  error: string | null;
};

const locks = new Map<string, Promise<unknown>>();

function dayRange(day: string) {
  const start = Date.parse(`${day}T00:00:00+05:30`);
  return [new Date(start).toISOString(), new Date(start + 86_400_000).toISOString()] as const;
}

function missingRelation(error: { code?: string; message?: string } | null | undefined) {
  return Boolean(error && (error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message ?? "")));
}

async function withLock<T>(key: string, work: () => Promise<T>) {
  const previous = locks.get(key) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const current = previous.then(() => new Promise<void>((resolve) => { release = resolve; }));
  locks.set(key, current);
  await previous.catch(() => undefined);
  try {
    return await work();
  } finally {
    release();
    if (locks.get(key) === current) locks.delete(key);
  }
}

function runFfmpeg(args: string[]) {
  return new Promise<void>((resolve, reject) => {
    if (!ffmpegPath) {
      reject(new Error("ffmpeg"));
      return;
    }
    const child = spawn(ffmpegPath, args, { windowsHide: true });
    let err = "";
    child.stderr.on("data", (chunk) => { err += String(chunk); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(err.slice(-800) || "ffmpeg"));
    });
  });
}

async function downloadObject(db: Db, bucket: string, path: string) {
  const file = await db.storage.from(bucket).download(path);
  if (file.error || !file.data) return null;
  return Buffer.from(await file.data.arrayBuffer());
}

async function loadVideo(db: Db, userId: string, day: string) {
  const row = await db.from("staff_monitoring_videos").select("id, storage_path, frame_count, started_at, ended_at, last_frame_at, updated_at").eq("user_id", userId).eq("work_date", day).maybeSingle();
  if (row.error) return { missing: missingRelation(row.error), video: null as VideoRow | null };
  return { missing: false, video: (row.data as VideoRow | null) ?? null };
}

async function loadPendingFrames(db: Db, userId: string, day: string, limit: number) {
  const [from, to] = dayRange(day);
  const { data, error } = await db
    .from("staff_monitoring_screenshots")
    .select("id, storage_path, captured_at")
    .eq("user_id", userId)
    .gte("captured_at", from)
    .lt("captured_at", to)
    .order("captured_at")
    .order("id")
    .limit(limit);
  if (error) return null;
  return (data ?? []) as FrameRow[];
}

async function countPendingFrames(db: Db, userId: string, day: string) {
  const [from, to] = dayRange(day);
  const { count, error } = await db
    .from("staff_monitoring_screenshots")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("captured_at", from)
    .lt("captured_at", to);
  if (error) return null;
  return count ?? 0;
}

export async function lastHistoryFrameAt(db: Db, userId: string) {
  const [shot, video] = await Promise.all([
    db.from("staff_monitoring_screenshots").select("captured_at").eq("user_id", userId).order("captured_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("staff_monitoring_videos").select("last_frame_at").eq("user_id", userId).order("last_frame_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const times = [shot.data?.captured_at, video.error ? null : video.data?.last_frame_at].filter(Boolean).map((value) => Date.parse(String(value)));
  return times.length ? Math.max(...times) : null;
}

async function encodeFrames(frames: Buffer[], output: string) {
  const dir = await mkdtemp(join(tmpdir(), "gg-monitor-"));
  try {
    const pattern = join(dir, "frame-%04d.jpg");
    await Promise.all(frames.map((frame, index) => writeFile(join(dir, `frame-${String(index + 1).padStart(4, "0")}.jpg`), frame)));
    await runFfmpeg([
      "-y", "-framerate", "2", "-i", pattern,
      "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p",
      "-an", "-movflags", "+faststart", output,
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function concatVideos(first: string, second: string, output: string) {
  const list = join(tmpdir(), `gg-monitor-concat-${Date.now()}-${Math.random().toString(16).slice(2)}.txt`);
  const line = (path: string) => `file '${path.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`;
  await writeFile(list, `${line(first)}\n${line(second)}\n`);
  try {
    await runFfmpeg(["-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", output]);
  } catch {
    await runFfmpeg([
      "-y", "-i", first, "-i", second,
      "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]",
      "-map", "[v]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p",
      "-an", "-movflags", "+faststart", output,
    ]);
  } finally {
    await rm(list, { force: true }).catch(() => undefined);
  }
}

async function encodePending(db: Db, userId: string, day: string, keepLatest: boolean) {
  const pending = await loadPendingFrames(db, userId, day, keepLatest ? FLUSH_BATCH + 1 : FLUSH_BATCH);
  if (!pending) return { ok: false as const, setup: false, encoded: 0 };
  const frames = keepLatest && pending.length > 1 ? pending.slice(0, -1) : keepLatest ? [] : pending;
  if (!frames.length) return { ok: true as const, setup: false, encoded: 0 };

  const current = await loadVideo(db, userId, day);
  if (current.missing) return { ok: false as const, setup: true, encoded: 0 };

  const dir = await mkdtemp(join(tmpdir(), "gg-monitor-day-"));
  try {
    const jpeg: Buffer[] = [];
    for (const frame of frames) {
      const bytes = await downloadObject(db, SCREENSHOT_BUCKET, frame.storage_path);
      if (!bytes) return { ok: false as const, setup: false, encoded: 0 };
      jpeg.push(bytes);
    }
    const segment = join(dir, "segment.mp4");
    const output = join(dir, "day.mp4");
    await encodeFrames(jpeg, segment);
    if (current.video) {
      const existing = await downloadObject(db, VIDEO_BUCKET, current.video.storage_path);
      if (!existing) return { ok: false as const, setup: false, encoded: 0 };
      const previous = join(dir, "previous.mp4");
      await writeFile(previous, existing);
      await concatVideos(previous, segment, output);
    } else {
      await writeFile(output, await readFile(segment));
    }

    const storagePath = `${userId}/${day}/day.mp4`;
    const uploaded = await db.storage.from(VIDEO_BUCKET).upload(storagePath, await readFile(output), { contentType: "video/mp4", upsert: true });
    if (uploaded.error) return { ok: false as const, setup: missingRelation(uploaded.error) || /bucket/i.test(uploaded.error.message ?? ""), encoded: 0 };

    const startedAt = current.video?.started_at ?? frames[0]!.captured_at;
    const endedAt = frames.at(-1)!.captured_at;
    const saved = await db.from("staff_monitoring_videos").upsert({
      user_id: userId,
      work_date: day,
      storage_path: storagePath,
      frame_count: (current.video?.frame_count ?? 0) + frames.length,
      started_at: startedAt,
      ended_at: endedAt,
      last_frame_at: endedAt,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,work_date" });
    if (saved.error) return { ok: false as const, setup: missingRelation(saved.error), encoded: 0 };
    if (!(await removeScreenshots(db, frames))) return { ok: false as const, setup: false, encoded: 0 };
    return { ok: true as const, setup: false, encoded: frames.length };
  } catch (error) {
    console.error("Screen video could not be saved.", error instanceof Error ? error.message : "unknown");
    return { ok: false as const, setup: false, encoded: 0 };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Turns saved screen frames into one video for this staff member and day. */
export async function flushDayVideo(db: Db, userId: string, day: string, finish: boolean) {
  return withLock(`${userId}:${day}`, async () => {
    let encoded = 0;
    for (let round = 0; round < (finish ? 400 : 1); round += 1) {
      const pending = await countPendingFrames(db, userId, day);
      if (pending == null) return { ok: false as const, setup: false, encoded };
      if (pending < 1 || (!finish && pending < BACKGROUND_MIN_FRAMES)) return { ok: true as const, setup: false, encoded };
      const result = await encodePending(db, userId, day, !finish);
      if (!result.ok) return { ...result, encoded };
      encoded += result.encoded;
      if (!result.encoded) break;
    }
    return { ok: true as const, setup: false, encoded };
  });
}

export async function loadDayVideoInfo(db: Db, userId: string, day: string, finish: boolean): Promise<DayVideoInfo> {
  const flushed = finish ? await flushDayVideo(db, userId, day, true) : { ok: true as const, setup: false };
  const [video, pending] = await Promise.all([loadVideo(db, userId, day), countPendingFrames(db, userId, day)]);
  if (video.missing || flushed.setup) {
    return { ready: false, pending: pending ?? 0, frameCount: 0, startedAt: null, endedAt: null, updatedAt: null, setup: true, error: "Run the monitoring video SQL, then refresh." };
  }
  if (!flushed.ok || pending == null) {
    return { ready: Boolean(video.video), pending: pending ?? 0, frameCount: video.video?.frame_count ?? 0, startedAt: video.video?.started_at ?? null, endedAt: video.video?.ended_at ?? null, updatedAt: video.video?.updated_at ?? null, setup: false, error: "The screen video could not be prepared. Try again." };
  }
  return {
    ready: Boolean(video.video) && pending === 0,
    pending,
    frameCount: (video.video?.frame_count ?? 0) + pending,
    startedAt: video.video?.started_at ?? null,
    endedAt: video.video?.ended_at ?? null,
    updatedAt: video.video?.updated_at ?? null,
    setup: false,
    error: null,
  };
}

export async function loadDayVideoFile(db: Db, userId: string, day: string) {
  const info = await loadDayVideoInfo(db, userId, day, true);
  if (info.setup || info.error || !info.ready) return { info, bytes: null as Buffer | null };
  const video = await loadVideo(db, userId, day);
  if (!video.video) return { info, bytes: null };
  const bytes = await downloadObject(db, VIDEO_BUCKET, video.video.storage_path);
  return { info, bytes };
}

export async function removeDayVideos(db: Db, userId: string | null, from: string, to: string) {
  for (let round = 0; round < 500; round += 1) {
    let query = db.from("staff_monitoring_videos").select("id, storage_path").gte("work_date", from).lte("work_date", to).limit(100);
    if (userId) query = query.eq("user_id", userId);
    const { data, error } = await query;
    if (error) return missingRelation(error);
    if (!data?.length) return true;
    const removed = await db.storage.from(VIDEO_BUCKET).remove(data.map((row) => String(row.storage_path)));
    if (removed.error && !missingRelation(removed.error)) return false;
    const deleted = await db.from("staff_monitoring_videos").delete().in("id", data.map((row) => row.id));
    if (deleted.error) return false;
    if (data.length < 100) return true;
  }
  return false;
}

export function scheduleDayVideoFlush(db: Db, userId: string) {
  const day = monitoringDate();
  const work = () => flushDayVideo(db, userId, day, false).catch(() => undefined);
  try {
    after(work);
  } catch {
    void work();
  }
}
