import type { Metadata } from "next";
import { PersonalDocuments } from "@/components/documents/personal-documents";
import type { PersonalDocument } from "@/app/staff/personal-documents/actions";
import { requireEmployee } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Documents | Global Guidance" };

const CATEGORIES = ["nic", "offer_letter", "passport", "contract", "certificate", "bank", "other"] as const;

export default async function PersonalDocumentsPage() {
  const profile = await requireEmployee();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff_personal_documents")
    .select("id, title, category, notes, file_name, mime_type, size_bytes, updated_at")
    .eq("owner_id", profile.id)
    .order("updated_at", { ascending: false });

  const setupNeeded = Boolean(error && /relation|schema cache|staff_personal_documents/i.test(error.message));
  const documents: PersonalDocument[] = ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    title: String(row.title ?? ""),
    category: CATEGORIES.includes(row.category as PersonalDocument["category"])
      ? (row.category as PersonalDocument["category"])
      : "other",
    notes: String(row.notes ?? ""),
    fileName: String(row.file_name ?? ""),
    mimeType: String(row.mime_type ?? ""),
    sizeBytes: Number(row.size_bytes ?? 0),
    updatedAt: String(row.updated_at ?? ""),
  }));

  return (
    <PersonalDocuments documents={documents} setupNeeded={setupNeeded} />
  );
}
