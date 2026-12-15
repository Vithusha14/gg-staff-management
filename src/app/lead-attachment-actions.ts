"use server";

import { revalidatePath } from "next/cache";
import { requireAnyRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

const BUCKET = "lead-attachments";
const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

export type LeadAttachmentCategory = "documents" | "payments";

export type LeadAttachment = {
  id: string;
  lead_id: string;
  category: LeadAttachmentCategory;
  title: string;
  notes: string | null;
  outcome: string | null;
  file_path: string;
  file_name: string;
  file_mime: string | null;
  file_size: number | null;
  uploaded_by: string | null;
  created_at: string;
  download_url: string | null;
  staff_viewed_at: string | null;
  staff_viewed_by: string | null;
  staff_verified_at: string | null;
  staff_verified_by: string | null;
};

function refreshLeadPaths(leadId: string) {
  revalidatePath("/staff/leads");
  revalidatePath("/hr/leads");
  revalidatePath("/admin/leads");
  revalidatePath(`/staff/leads/${leadId}`);
  revalidatePath(`/hr/leads/${leadId}`);
  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath("/staff/documents");
  revalidatePath("/hr/documents");
  revalidatePath("/admin/documents");
  revalidatePath("/student/documents");
  revalidatePath("/student/dashboard");
}

function mapAttachmentRow(
  row: Record<string, unknown>,
  download_url: string | null,
): LeadAttachment {
  return {
    id: String(row.id),
    lead_id: String(row.lead_id),
    category: row.category as LeadAttachmentCategory,
    title: String(row.title ?? ""),
    notes: row.notes == null ? null : String(row.notes),
    outcome: row.outcome == null ? null : String(row.outcome),
    file_path: String(row.file_path ?? ""),
    file_name: String(row.file_name ?? ""),
    file_mime: row.file_mime == null ? null : String(row.file_mime),
    file_size: typeof row.file_size === "number" ? row.file_size : null,
    uploaded_by: row.uploaded_by == null ? null : String(row.uploaded_by),
    created_at: String(row.created_at),
    download_url,
    staff_viewed_at:
      row.staff_viewed_at == null ? null : String(row.staff_viewed_at),
    staff_viewed_by:
      row.staff_viewed_by == null ? null : String(row.staff_viewed_by),
    staff_verified_at:
      row.staff_verified_at == null ? null : String(row.staff_verified_at),
    staff_verified_by:
      row.staff_verified_by == null ? null : String(row.staff_verified_by),
  };
}

const ATTACHMENT_SELECT =
  "id, lead_id, category, title, notes, outcome, file_path, file_name, file_mime, file_size, uploaded_by, created_at, staff_viewed_at, staff_viewed_by, staff_verified_at, staff_verified_by";

function sanitizeFileName(name: string) {
  return name.replace(/[^\w.\-()+ ]+/g, "_").slice(0, 180) || "file";
}

function titleFromFileName(fileName: string) {
  const base = fileName.replace(/\.[^.]+$/, "").trim();
  return base.slice(0, 120) || "Attachment";
}

function normalizeCategory(raw: string): LeadAttachmentCategory | null {
  const value = raw.trim().toLowerCase();
  if (value === "documents" || value === "document") return "documents";
  if (value === "payments" || value === "payment") return "payments";
  return null;
}

async function assertCanAccessLead(
  supabase: Awaited<ReturnType<typeof createClient>>,
  role: string,
  userId: string,
  leadId: string
) {
  if (role === "staff") {
    const { data: lead } = await supabase
      .from("leads")
      .select("id, assigned_to")
      .eq("id", leadId)
      .maybeSingle();
    if (!lead || lead.assigned_to !== userId) {
      return { ok: false as const, message: "Lead not found or not assigned to you" };
    }
  }
  if (role === "student") {
    const { data: lead } = await supabase
      .from("leads")
      .select("id, student_user_id")
      .eq("id", leadId)
      .maybeSingle();
    if (!lead || lead.student_user_id !== userId) {
      return { ok: false as const, message: "Lead not found or not linked to your account" };
    }
  }
  return { ok: true as const };
}

export async function listLeadAttachmentsAction(
  leadId: string,
  category: LeadAttachmentCategory
): Promise<{ ok: true; items: LeadAttachment[] } | { ok: false; message: string }> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin", "student"]);

  const id = String(leadId ?? "").trim();
  const categoryRaw = normalizeCategory(String(category ?? ""));
  if (!id) return { ok: false, message: "Lead required" };
  if (!categoryRaw) return { ok: false, message: "Category must be documents or payments" };

  const supabase = await createClient();
  const access = await assertCanAccessLead(supabase, actor.role, actor.id, id);
  if (!access.ok) return access;

  const primary = await supabase
    .from("lead_attachments")
    .select(ATTACHMENT_SELECT)
    .eq("lead_id", id)
    .eq("category", categoryRaw)
    .order("created_at", { ascending: false });

  let rows: Record<string, unknown>[] = (primary.data ?? []) as Record<string, unknown>[];
  let listError = primary.error;

  if (listError && /staff_viewed|staff_verified|column/i.test(listError.message)) {
    const legacy = await supabase
      .from("lead_attachments")
      .select(
        "id, lead_id, category, title, notes, outcome, file_path, file_name, file_mime, file_size, uploaded_by, created_at",
      )
      .eq("lead_id", id)
      .eq("category", categoryRaw)
      .order("created_at", { ascending: false });
    rows = (legacy.data ?? []) as Record<string, unknown>[];
    listError = legacy.error;
  }

  if (listError) {
    console.error("list lead attachments failed", listError.message);
    return {
      ok: false,
      message:
        /relation|does not exist|schema cache/i.test(listError.message)
          ? "Attachments table missing. Ask Admin to run the lead_attachments migration."
          : "Could not load attachments",
    };
  }

  const items: LeadAttachment[] = [];
  for (const row of rows) {
    const path = String(row.file_path ?? "");
    let download_url: string | null = null;
    if (path) {
      const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
      download_url = signed.data?.signedUrl ?? null;
    }
    items.push(mapAttachmentRow(row as Record<string, unknown>, download_url));
  }

  return { ok: true, items };
}

export async function reviewLeadAttachmentAction(input: {
  attachmentId: string;
  action: "viewed" | "verified";
}): Promise<
  | { ok: true; message: string; attachment: LeadAttachment }
  | { ok: false; message: string }
> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin"]);
  const attachmentId = String(input.attachmentId ?? "").trim();
  if (!attachmentId) return { ok: false, message: "Attachment required." };

  const supabase = await createClient();
  const { data: existing, error: loadError } = await supabase
    .from("lead_attachments")
    .select(ATTACHMENT_SELECT)
    .eq("id", attachmentId)
    .maybeSingle();

  if (loadError || !existing) {
    return {
      ok: false,
      message: loadError?.message?.includes("column")
        ? "Run migration 20261215140000_lead_attachment_staff_review.sql first."
        : "Attachment not found.",
    };
  }

  const access = await assertCanAccessLead(
    supabase,
    actor.role,
    actor.id,
    String(existing.lead_id),
  );
  if (!access.ok) return access;

  const now = new Date().toISOString();
  const patch: Record<string, unknown> =
    input.action === "verified"
      ? {
          staff_viewed_at: existing.staff_viewed_at ?? now,
          staff_viewed_by: existing.staff_viewed_by ?? actor.id,
          staff_verified_at: now,
          staff_verified_by: actor.id,
        }
      : {
          staff_viewed_at: now,
          staff_viewed_by: actor.id,
        };

  const { data: updated, error } = await supabase
    .from("lead_attachments")
    .update(patch)
    .eq("id", attachmentId)
    .select(ATTACHMENT_SELECT)
    .single();

  if (error || !updated) {
    return { ok: false, message: error?.message || "Could not update review status." };
  }

  const path = String(updated.file_path ?? "");
  let download_url: string | null = null;
  if (path) {
    const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
    download_url = signed.data?.signedUrl ?? null;
  }

  const { data: lead } = await supabase
    .from("leads")
    .select("student_user_id")
    .eq("id", updated.lead_id)
    .maybeSingle();

  if (lead?.student_user_id && input.action === "verified") {
    await supabase.from("notifications").insert({
      user_id: lead.student_user_id,
      created_by: actor.id,
      notification_type: "student_portal",
      title: "Document checked by counsellor",
      body: `“${updated.title || updated.file_name}” was verified by your counsellor.`,
    });
  } else if (lead?.student_user_id && input.action === "viewed" && !existing.staff_viewed_at) {
    await supabase.from("notifications").insert({
      user_id: lead.student_user_id,
      created_by: actor.id,
      notification_type: "student_portal",
      title: "Counsellor viewed your document",
      body: `“${updated.title || updated.file_name}” was viewed by your counsellor.`,
    });
  }

  refreshLeadPaths(String(updated.lead_id));
  return {
    ok: true,
    message:
      input.action === "verified"
        ? "Document verified. Student can see this on My Documents."
        : "Marked as viewed. Student can see this on My Documents.",
    attachment: mapAttachmentRow(updated as Record<string, unknown>, download_url),
  };
}

export async function uploadLeadAttachmentAction(
  formData: FormData
): Promise<
  | { ok: true; message: string; attachment: LeadAttachment }
  | { ok: false; message: string }
> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin", "student"]);

  const leadId = String(formData.get("lead_id") ?? formData.get("leadId") ?? "").trim();
  const categoryRaw = normalizeCategory(String(formData.get("category") ?? ""));
  const titleInput = String(formData.get("title") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const outcome = String(formData.get("outcome") ?? "").trim() || null;
  const customFileName = String(formData.get("file_name") ?? "").trim();
  const file = formData.get("file");

  if (!leadId) return { ok: false, message: "Lead required" };
  if (!categoryRaw) {
    return { ok: false, message: "Category must be documents or payments" };
  }
  if (!(file instanceof File) || file.size <= 0) {
    return { ok: false, message: "Choose a file to upload" };
  }
  if (file.size > MAX_BYTES) {
    return { ok: false, message: "File too large (max 15 MB)" };
  }
  const mime = file.type || "application/octet-stream";
  if (!ALLOWED_MIME.has(mime)) {
    return { ok: false, message: "File type not allowed. Use PDF, image, Word, or Excel." };
  }

  const supabase = await createClient();
  const access = await assertCanAccessLead(supabase, actor.role, actor.id, leadId);
  if (!access.ok) return access;

  const originalName = sanitizeFileName(file.name || "upload.bin");
  const displayName = sanitizeFileName(customFileName || titleInput || originalName);
  const title = titleInput ? titleInput.slice(0, 120) : titleFromFileName(displayName);
  const path = `${leadId}/${categoryRaw}/${crypto.randomUUID()}-${originalName}`;

  const buffer = Buffer.from(await file.arrayBuffer());
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, buffer, {
    contentType: mime,
    upsert: false,
  });
  if (upErr) {
    console.error("lead attachment upload failed", upErr.message);
    return { ok: false, message: "Upload failed. Try again." };
  }

  const { data, error } = await supabase
    .from("lead_attachments")
    .insert({
      lead_id: leadId,
      category: categoryRaw,
      title,
      notes,
      outcome: categoryRaw === "payments" ? outcome : null,
      file_path: path,
      file_name: displayName,
      file_mime: mime,
      file_size: file.size,
      uploaded_by: actor.id,
    })
    .select(
      "id, lead_id, category, title, notes, outcome, file_path, file_name, file_mime, file_size, uploaded_by, created_at"
    )
    .single();

  if (error || !data) {
    await supabase.storage.from(BUCKET).remove([path]);
    console.error("lead attachment insert failed", error?.message);
    return {
      ok: false,
      message:
        /relation|does not exist|schema cache/i.test(error?.message ?? "")
          ? "Attachments table missing. Ask Admin to run the lead_attachments migration."
          : "File uploaded but database save failed. Try again.",
    };
  }

  const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
  refreshLeadPaths(leadId);

  return {
    ok: true,
    message: "File saved",
    attachment: mapAttachmentRow(
      { ...data, file_path: path } as Record<string, unknown>,
      signed.data?.signedUrl ?? null,
    ),
  };
}

export async function deleteLeadAttachmentAction(
  attachmentId: string
): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin", "student"]);

  const id = String(attachmentId ?? "").trim();
  if (!id) return { ok: false, message: "Attachment required" };

  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("lead_attachments")
    .select("id, lead_id, file_path")
    .eq("id", id)
    .maybeSingle();

  if (error || !row) {
    return { ok: false, message: "Attachment not found" };
  }

  const leadId = String(row.lead_id);
  const access = await assertCanAccessLead(supabase, actor.role, actor.id, leadId);
  if (!access.ok) return access;

  const path = String(row.file_path ?? "");
  const { error: delErr } = await supabase.from("lead_attachments").delete().eq("id", id);
  if (delErr) {
    console.error("delete lead attachment failed", delErr.message);
    return { ok: false, message: "Could not delete attachment" };
  }

  if (path) {
    await supabase.storage.from(BUCKET).remove([path]);
  }

  refreshLeadPaths(leadId);
  return { ok: true, message: "Attachment deleted" };
}

export async function replaceLeadAttachmentAction(
  formData: FormData
): Promise<
  | { ok: true; message: string; attachment: LeadAttachment }
  | { ok: false; message: string }
> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin", "student"]);

  const attachmentId = String(
    formData.get("attachment_id") ?? formData.get("attachmentId") ?? ""
  ).trim();
  const titleInput = String(formData.get("title") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const outcome = String(formData.get("outcome") ?? "").trim() || null;
  const customFileName = String(formData.get("file_name") ?? "").trim();
  const file = formData.get("file");

  if (!attachmentId) return { ok: false, message: "Attachment required" };
  if (!(file instanceof File) || file.size <= 0) {
    return { ok: false, message: "Choose a replacement file" };
  }
  if (file.size > MAX_BYTES) {
    return { ok: false, message: "File too large (max 15 MB)" };
  }
  const mime = file.type || "application/octet-stream";
  if (!ALLOWED_MIME.has(mime)) {
    return { ok: false, message: "File type not allowed. Use PDF, image, Word, or Excel." };
  }

  const supabase = await createClient();
  const { data: existing, error: findErr } = await supabase
    .from("lead_attachments")
    .select("id, lead_id, category, file_path, title, notes, outcome")
    .eq("id", attachmentId)
    .maybeSingle();

  if (findErr || !existing) {
    return { ok: false, message: "Attachment not found" };
  }

  const leadId = String(existing.lead_id);
  const categoryRaw = normalizeCategory(String(existing.category));
  if (!categoryRaw) {
    return { ok: false, message: "Invalid attachment category" };
  }
  const access = await assertCanAccessLead(supabase, actor.role, actor.id, leadId);
  if (!access.ok) return access;

  const originalName = sanitizeFileName(file.name || "upload.bin");
  const displayName = sanitizeFileName(customFileName || titleInput || originalName);
  const title = titleInput
    ? titleInput.slice(0, 120)
    : titleFromFileName(displayName);
  const newPath = `${leadId}/${categoryRaw}/${crypto.randomUUID()}-${originalName}`;
  const oldPath = String(existing.file_path ?? "");

  const buffer = Buffer.from(await file.arrayBuffer());
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(newPath, buffer, {
    contentType: mime,
    upsert: false,
  });
  if (upErr) {
    console.error("replace lead attachment upload failed", upErr.message);
    return { ok: false, message: "Upload failed. Try again." };
  }

  const { data, error } = await supabase
    .from("lead_attachments")
    .update({
      title,
      notes: notes ?? existing.notes,
      outcome: categoryRaw === "payments" ? outcome ?? existing.outcome : null,
      file_path: newPath,
      file_name: displayName,
      file_mime: mime,
      file_size: file.size,
      uploaded_by: actor.id,
    })
    .eq("id", attachmentId)
    .select(
      "id, lead_id, category, title, notes, outcome, file_path, file_name, file_mime, file_size, uploaded_by, created_at"
    )
    .single();

  if (error || !data) {
    await supabase.storage.from(BUCKET).remove([newPath]);
    console.error("replace lead attachment update failed", error?.message);
    return { ok: false, message: "Could not replace attachment" };
  }

  if (oldPath && oldPath !== newPath) {
    await supabase.storage.from(BUCKET).remove([oldPath]);
  }

  const signed = await supabase.storage.from(BUCKET).createSignedUrl(newPath, 60 * 60);
  refreshLeadPaths(leadId);

  return {
    ok: true,
    message: "File replaced",
    attachment: mapAttachmentRow(
      { ...data, file_path: newPath } as Record<string, unknown>,
      signed.data?.signedUrl ?? null,
    ),
  };
}
