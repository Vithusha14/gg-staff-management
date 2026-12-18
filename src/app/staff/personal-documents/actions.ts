"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireEmployee } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

const BUCKET = "staff-personal-documents";
const MAX_BYTES = 10 * 1024 * 1024;
const CATEGORIES = ["nic", "offer_letter", "passport", "contract", "certificate", "bank", "other"] as const;

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export type PersonalDocument = {
  id: string;
  title: string;
  category: (typeof CATEGORIES)[number];
  notes: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: string;
};

export type DocumentActionResult =
  | { ok: true; message: string; url?: string }
  | { ok: false; message: string };

const detailsSchema = z.object({
  title: z.string().trim().min(2, "Enter a document name.").max(120),
  category: z.enum(CATEGORIES),
  notes: z.string().trim().max(500).optional().default(""),
});

function missingTable(message: string | undefined) {
  return /relation|schema cache|staff_personal_documents/i.test(message ?? "");
}

function setupMessage() {
  return "Documents are not ready yet. Run migration 20261218100000_staff_personal_documents.sql in the Supabase SQL editor.";
}

function safeFileName(name: string) {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").slice(0, 80);
  return cleaned || "document";
}

function readFile(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false as const, message: "Choose a file to upload." };
  }
  if (file.size > MAX_BYTES) {
    return { ok: false as const, message: "File must be 10 MB or smaller." };
  }
  if (file.type && !ALLOWED_TYPES.has(file.type)) {
    return { ok: false as const, message: "Upload a PDF, Word document, or image." };
  }
  return { ok: true as const, file };
}

async function ownRow(id: string, ownerId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff_personal_documents")
    .select("id, storage_path")
    .eq("id", id)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) return { error: error.message, row: null };
  return { error: null, row: data as { id: string; storage_path: string } | null };
}

export async function uploadPersonalDocumentAction(formData: FormData): Promise<DocumentActionResult> {
  const actor = await requireEmployee();
  const parsed = detailsSchema.safeParse({
    title: formData.get("title"),
    category: formData.get("category"),
    notes: formData.get("notes") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the document details." };
  }
  const fileResult = readFile(formData);
  if (!fileResult.ok) return fileResult;

  const supabase = await createClient();
  const id = crypto.randomUUID();
  const path = `${actor.id}/${id}/${safeFileName(fileResult.file.name)}`;
  const bytes = new Uint8Array(await fileResult.file.arrayBuffer());
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, bytes, {
    contentType: fileResult.file.type || "application/octet-stream",
    upsert: false,
  });
  if (uploadError) {
    return {
      ok: false,
      message: /bucket|not found/i.test(uploadError.message)
        ? setupMessage()
        : "The file could not be uploaded. Try again.",
    };
  }

  const { error } = await supabase.from("staff_personal_documents").insert({
    id,
    owner_id: actor.id,
    title: parsed.data.title,
    category: parsed.data.category,
    notes: parsed.data.notes || null,
    file_name: fileResult.file.name,
    storage_path: path,
    mime_type: fileResult.file.type || null,
    size_bytes: fileResult.file.size,
  });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    return { ok: false, message: missingTable(error.message) ? setupMessage() : "The document could not be saved." };
  }

  revalidatePath("/staff/personal-documents");
  return { ok: true, message: "Document uploaded." };
}

export async function updatePersonalDocumentAction(formData: FormData): Promise<DocumentActionResult> {
  const actor = await requireEmployee();
  const id = String(formData.get("id") ?? "");
  if (!z.string().uuid().safeParse(id).success) {
    return { ok: false, message: "That document could not be found." };
  }
  const parsed = detailsSchema.safeParse({
    title: formData.get("title"),
    category: formData.get("category"),
    notes: formData.get("notes") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the document details." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("staff_personal_documents")
    .update({
      title: parsed.data.title,
      category: parsed.data.category,
      notes: parsed.data.notes || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("owner_id", actor.id);
  if (error) {
    return { ok: false, message: missingTable(error.message) ? setupMessage() : "The document could not be updated." };
  }

  revalidatePath("/staff/personal-documents");
  return { ok: true, message: "Document updated." };
}

export async function replacePersonalDocumentAction(formData: FormData): Promise<DocumentActionResult> {
  const actor = await requireEmployee();
  const id = String(formData.get("id") ?? "");
  if (!z.string().uuid().safeParse(id).success) {
    return { ok: false, message: "That document could not be found." };
  }
  const fileResult = readFile(formData);
  if (!fileResult.ok) return fileResult;

  const existing = await ownRow(id, actor.id);
  if (existing.error) {
    return { ok: false, message: missingTable(existing.error) ? setupMessage() : "The document could not be replaced." };
  }
  if (!existing.row) return { ok: false, message: "That document could not be found." };

  const supabase = await createClient();
  const path = `${actor.id}/${id}/${Date.now()}-${safeFileName(fileResult.file.name)}`;
  const bytes = new Uint8Array(await fileResult.file.arrayBuffer());
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, bytes, {
    contentType: fileResult.file.type || "application/octet-stream",
    upsert: false,
  });
  if (uploadError) return { ok: false, message: "The new file could not be uploaded." };

  const { error } = await supabase
    .from("staff_personal_documents")
    .update({
      file_name: fileResult.file.name,
      storage_path: path,
      mime_type: fileResult.file.type || null,
      size_bytes: fileResult.file.size,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("owner_id", actor.id);
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    return { ok: false, message: "The document could not be replaced." };
  }

  if (existing.row.storage_path !== path) {
    await supabase.storage.from(BUCKET).remove([existing.row.storage_path]);
  }
  revalidatePath("/staff/personal-documents");
  return { ok: true, message: "File replaced." };
}

export async function deletePersonalDocumentAction(id: string): Promise<DocumentActionResult> {
  const actor = await requireEmployee();
  if (!z.string().uuid().safeParse(id).success) {
    return { ok: false, message: "That document could not be found." };
  }
  const existing = await ownRow(id, actor.id);
  if (existing.error) {
    return { ok: false, message: missingTable(existing.error) ? setupMessage() : "The document could not be removed." };
  }
  if (!existing.row) return { ok: false, message: "That document could not be found." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("staff_personal_documents")
    .delete()
    .eq("id", id)
    .eq("owner_id", actor.id);
  if (error) return { ok: false, message: "The document could not be removed." };
  await supabase.storage.from(BUCKET).remove([existing.row.storage_path]);
  revalidatePath("/staff/personal-documents");
  return { ok: true, message: "Document removed." };
}

export async function openPersonalDocumentAction(id: string): Promise<DocumentActionResult> {
  const actor = await requireEmployee();
  if (!z.string().uuid().safeParse(id).success) {
    return { ok: false, message: "That document could not be found." };
  }
  const existing = await ownRow(id, actor.id);
  if (!existing.row) return { ok: false, message: "That document could not be found." };
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(existing.row.storage_path, 60);
  if (error || !data?.signedUrl) return { ok: false, message: "The file could not be opened." };
  return { ok: true, message: "Opening document.", url: data.signedUrl };
}
