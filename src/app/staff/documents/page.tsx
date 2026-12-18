import type { Metadata } from "next";
import {
  DocumentsEsign,
  type AgreementRow,
  type ChecklistRow,
  type DocLeadOption,
  type InterviewRow,
} from "@/components/documents/documents-esign";

import type { LeadAttachment } from "@/app/lead-attachment-actions";
import { requireEmployee } from "@/lib/auth/server";
import { getHomePath } from "@/lib/positions/paths";
import { showsMyDocuments } from "@/lib/positions/portal-nav";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export const instant = false;

export const metadata: Metadata = { title: "Documents & E-sign | Global Guidance" };

const BUCKET = "lead-attachments";

export default async function StaffDocumentsPage() {
  const profile = await requireEmployee();
  if (!showsMyDocuments(profile.positionCode)) redirect(getHomePath(profile));
  const supabase = await createClient();

  const [leadsRes, checklistsRes, itemsRes, agreementsRes, interviewsRes] = await Promise.all([
    supabase
      .from("leads")
      .select("id, student_name, destination")
      .eq("assigned_to", profile.id)
      .order("updated_at", { ascending: false })
      .limit(100),
    supabase.from("document_checklists").select("*").order("updated_at", { ascending: false }).limit(100),
    supabase.from("document_checklist_items").select("*").order("sort_order"),
    supabase.from("document_agreements").select("*").order("created_at", { ascending: false }).limit(50),
    supabase.from("document_interviews").select("*").order("created_at", { ascending: false }).limit(50),
  ]);

  const setupNeeded = [checklistsRes, itemsRes, agreementsRes, interviewsRes].some((r) =>
    r.error?.message?.includes("relation"),
  );

  const leads: DocLeadOption[] = ((leadsRes.data ?? []) as Record<string, unknown>[]).map((l) => ({
    id: String(l.id),
    name: String(l.student_name),
    country: (l.destination as string | null) ?? null,
  }));
  const leadName = new Map(leads.map((l) => [l.id, l.name]));

  const allLeadIds = [
    ...new Set([
      ...((checklistsRes.data ?? []) as Record<string, unknown>[]).map((c) => String(c.lead_id)),
      ...((agreementsRes.data ?? []) as Record<string, unknown>[])
        .map((a) => (a.lead_id ? String(a.lead_id) : ""))
        .filter(Boolean),
      ...leads.map((l) => l.id),
    ]),
  ];
  if (allLeadIds.length) {
    const extra = await supabase.from("leads").select("id, student_name").in("id", allLeadIds);
    for (const row of (extra.data ?? []) as Record<string, unknown>[]) {
      leadName.set(String(row.id), String(row.student_name));
    }
  }

  const itemsByChecklist = new Map<
    string,
    Array<{
      id: string;
      title: string;
      status: string;
      staff_viewed_at: string | null;
      staff_verified_at: string | null;
    }>
  >();
  for (const item of (itemsRes.data ?? []) as Record<string, unknown>[]) {
    const cid = String(item.checklist_id);
    const list = itemsByChecklist.get(cid) ?? [];
    list.push({
      id: String(item.id),
      title: String(item.title),
      status: String(item.status),
      staff_viewed_at: item.staff_viewed_at == null ? null : String(item.staff_viewed_at),
      staff_verified_at:
        item.staff_verified_at == null ? null : String(item.staff_verified_at),
    });
    itemsByChecklist.set(cid, list);
  }

  const uploadsByLead = new Map<string, LeadAttachment[]>();
  if (allLeadIds.length) {
    const attachPrimary = await supabase
      .from("lead_attachments")
      .select(
        "id, lead_id, category, title, notes, outcome, file_path, file_name, file_mime, file_size, uploaded_by, created_at, staff_viewed_at, staff_viewed_by, staff_verified_at, staff_verified_by",
      )
      .in("lead_id", allLeadIds)
      .eq("category", "documents")
      .order("created_at", { ascending: false });

    let attachRows = (attachPrimary.data ?? []) as Record<string, unknown>[];
    if (
      attachPrimary.error &&
      /staff_viewed|staff_verified|column/i.test(attachPrimary.error.message)
    ) {
      const legacy = await supabase
        .from("lead_attachments")
        .select(
          "id, lead_id, category, title, notes, outcome, file_path, file_name, file_mime, file_size, uploaded_by, created_at",
        )
        .in("lead_id", allLeadIds)
        .eq("category", "documents")
        .order("created_at", { ascending: false });
      attachRows = (legacy.data ?? []) as Record<string, unknown>[];
    }

    for (const row of attachRows) {
      const leadId = String(row.lead_id);
      const path = String(row.file_path ?? "");
      let download_url: string | null = null;
      if (path) {
        const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
        download_url = signed.data?.signedUrl ?? null;
      }
      const list = uploadsByLead.get(leadId) ?? [];
      list.push({
        id: String(row.id),
        lead_id: leadId,
        category: "documents",
        title: String(row.title ?? ""),
        notes: row.notes == null ? null : String(row.notes),
        outcome: row.outcome == null ? null : String(row.outcome),
        file_path: path,
        file_name: String(row.file_name ?? ""),
        file_mime: row.file_mime == null ? null : String(row.file_mime),
        file_size: typeof row.file_size === "number" ? row.file_size : null,
        uploaded_by: row.uploaded_by == null ? null : String(row.uploaded_by),
        created_at: String(row.created_at),
        download_url,
        staff_viewed_at: row.staff_viewed_at == null ? null : String(row.staff_viewed_at),
        staff_viewed_by: row.staff_viewed_by == null ? null : String(row.staff_viewed_by),
        staff_verified_at:
          row.staff_verified_at == null ? null : String(row.staff_verified_at),
        staff_verified_by:
          row.staff_verified_by == null ? null : String(row.staff_verified_by),
      });
      uploadsByLead.set(leadId, list);
    }
  }

  const checklists: ChecklistRow[] = ((checklistsRes.data ?? []) as Record<string, unknown>[]).map(
    (c) => {
      const leadId = String(c.lead_id);
      return {
        id: String(c.id),
        lead_id: leadId,
        lead_name: leadName.get(leadId) ?? "Student",
        country: (c.country as string | null) ?? null,
        counsellor: profile.fullName,
        status: String(c.status),
        items: itemsByChecklist.get(String(c.id)) ?? [],
        uploads: uploadsByLead.get(leadId) ?? [],
      };
    },
  );

  const agreements: AgreementRow[] = ((agreementsRes.data ?? []) as Record<string, unknown>[]).map(
    (a) => ({
      id: String(a.id),
      title: String(a.title),
      status: String(a.status),
      signer_name: (a.signer_name as string | null) ?? null,
      lead_name: a.lead_id ? leadName.get(String(a.lead_id)) ?? null : null,
      created_at: String(a.created_at),
    }),
  );

  const interviews: InterviewRow[] = ((interviewsRes.data ?? []) as Record<string, unknown>[]).map(
    (i) => ({
      id: String(i.id),
      kind: String(i.kind),
      lead_name: i.lead_id ? leadName.get(String(i.lead_id)) ?? null : null,
      scheduled_at: (i.scheduled_at as string | null) ?? null,
      outcome: (i.outcome as string | null) ?? null,
      notes: (i.notes as string | null) ?? null,
    }),
  );

  return (
    <DocumentsEsign
      leads={leads}
      checklists={checklists}
      agreements={agreements}
      interviews={interviews}
      setupNeeded={setupNeeded}
    />
  );
}
