"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/server";
import { EVENT_IMAGE_BUCKET, type EventAudience } from "@/lib/events/types";
import { createClient } from "@/lib/supabase/server";

export type EventActionResult = { ok: boolean; message: string };

const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

function parseAudience(raw: unknown): EventAudience | null {
  if (raw === "all" || raw === "staff" || raw === "hr" || raw === "admin") return raw;
  return null;
}

function revalidateEvents() {
  revalidatePath("/admin/events");
  revalidatePath("/staff/events");
  revalidatePath("/hr/events");
  revalidatePath("/staff/notifications");
  revalidatePath("/hr/notifications");
  revalidatePath("/admin/notifications");
}

function parseTimes(
  startsRaw: string,
  endsRaw: string,
): { ok: true; startsAt: Date; endsAt: string | null } | { ok: false; message: string } {
  const startsAt = new Date(startsRaw);
  if (Number.isNaN(startsAt.getTime())) {
    return { ok: false, message: "Enter a valid start date and time." };
  }
  let endsAt: string | null = null;
  if (endsRaw.trim()) {
    const end = new Date(endsRaw);
    if (Number.isNaN(end.getTime())) return { ok: false, message: "Invalid end time." };
    if (end < startsAt) return { ok: false, message: "End time must be after start time." };
    endsAt = end.toISOString();
  }
  return { ok: true, startsAt, endsAt };
}

async function uploadEventImage(
  supabase: Awaited<ReturnType<typeof createClient>>,
  eventId: string,
  file: File | null,
): Promise<{ path: string | null; error?: string }> {
  if (!file || file.size === 0) return { path: null };
  if (file.size > 5 * 1024 * 1024) return { path: null, error: "Image must be 5MB or smaller." };
  const ext = IMAGE_TYPES[file.type];
  if (!ext) return { path: null, error: "Use JPG, PNG, WEBP, or GIF." };

  const path = `${eventId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(EVENT_IMAGE_BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) {
    return {
      path: null,
      error: `Image upload failed (${error.message}). Run the updated setup SQL for the image bucket.`,
    };
  }
  return { path };
}

export async function createCompanyEventAction(formData: FormData): Promise<EventActionResult> {
  const profile = await requireRole("admin");

  const title = String(formData.get("title") ?? "").trim();
  if (title.length < 2) return { ok: false, message: "Title is required." };

  const audience = parseAudience(String(formData.get("audience") ?? ""));
  if (!audience) return { ok: false, message: "Choose a valid audience." };

  const times = parseTimes(
    String(formData.get("startsAt") ?? ""),
    String(formData.get("endsAt") ?? ""),
  );
  if (!times.ok) return { ok: false, message: times.message };

  const image = formData.get("image");
  const imageFile = image instanceof File ? image : null;

  const eventId = crypto.randomUUID();
  const supabase = await createClient();

  const uploaded = await uploadEventImage(supabase, eventId, imageFile);
  if (uploaded.error) return { ok: false, message: uploaded.error };

  const { error } = await supabase.from("company_events").insert({
    id: eventId,
    title,
    description: String(formData.get("description") ?? "").trim() || null,
    location: String(formData.get("location") ?? "").trim() || null,
    image_path: uploaded.path,
    starts_at: times.startsAt.toISOString(),
    ends_at: times.endsAt,
    audience,
    created_by: profile.id,
    is_active: true,
  });

  if (error) {
    if (uploaded.path) {
      await supabase.storage.from(EVENT_IMAGE_BUCKET).remove([uploaded.path]);
    }
    return {
      ok: false,
      message: `Could not create event (${error.message}). If the table is missing, use Copy setup SQL.`,
    };
  }

  revalidateEvents();
  return { ok: true, message: "Event created." };
}

export async function updateCompanyEventAction(formData: FormData): Promise<EventActionResult> {
  await requireRole("admin");
  const id = String(formData.get("id") ?? "");
  if (!id) return { ok: false, message: "Missing event id." };

  const title = String(formData.get("title") ?? "").trim();
  if (title.length < 2) return { ok: false, message: "Title is required." };

  const audience = parseAudience(String(formData.get("audience") ?? ""));
  if (!audience) return { ok: false, message: "Choose a valid audience." };

  const times = parseTimes(
    String(formData.get("startsAt") ?? ""),
    String(formData.get("endsAt") ?? ""),
  );
  if (!times.ok) return { ok: false, message: times.message };

  const isActive = String(formData.get("isActive") ?? "true") === "true";
  const removeImage = String(formData.get("removeImage") ?? "") === "1";
  const image = formData.get("image");
  const imageFile = image instanceof File ? image : null;

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("company_events")
    .select("image_path")
    .eq("id", id)
    .maybeSingle();

  let imagePath = (existing?.image_path as string | null) ?? null;

  if (removeImage && imagePath) {
    await supabase.storage.from(EVENT_IMAGE_BUCKET).remove([imagePath]);
    imagePath = null;
  }

  if (imageFile && imageFile.size > 0) {
    const uploaded = await uploadEventImage(supabase, id, imageFile);
    if (uploaded.error) return { ok: false, message: uploaded.error };
    if (imagePath) await supabase.storage.from(EVENT_IMAGE_BUCKET).remove([imagePath]);
    imagePath = uploaded.path;
  }

  const { error } = await supabase
    .from("company_events")
    .update({
      title,
      description: String(formData.get("description") ?? "").trim() || null,
      location: String(formData.get("location") ?? "").trim() || null,
      image_path: imagePath,
      starts_at: times.startsAt.toISOString(),
      ends_at: times.endsAt,
      audience,
      is_active: isActive,
      alert_sent_at: null,
    })
    .eq("id", id);

  if (error) return { ok: false, message: error.message };

  revalidateEvents();
  return { ok: true, message: "Event updated." };
}

export async function deleteCompanyEventAction(id: string): Promise<EventActionResult> {
  await requireRole("admin");
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("company_events")
    .select("image_path")
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabase.from("company_events").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };

  const imagePath = existing?.image_path as string | null | undefined;
  if (imagePath) {
    await supabase.storage.from(EVENT_IMAGE_BUCKET).remove([imagePath]);
  }

  revalidateEvents();
  return { ok: true, message: "Event deleted." };
}
