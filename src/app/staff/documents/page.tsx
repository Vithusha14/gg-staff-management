import type { Metadata } from "next";
import {
  DocumentsEsign,
  type AgreementRow,
  type ChecklistRow,
  type DocLeadOption,
  type InterviewRow,
} from "@/components/documents/documents-esign";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Documents & E-sign | Global Guidance" };

export default async function StaffDocumentsPage() {
  const profile = await requireRole("staff");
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

  // Also resolve names for any checklist leads not in assigned list
  const allLeadIds = [
    ...new Set([
      ...((checklistsRes.data ?? []) as Record<string, unknown>[]).map((c) => String(c.lead_id)),
      ...((agreementsRes.data ?? []) as Record<string, unknown>[])
        .map((a) => (a.lead_id ? String(a.lead_id) : ""))
        .filter(Boolean),
    ]),
  ];
  if (allLeadIds.length) {
    const extra = await supabase.from("leads").select("id, student_name").in("id", allLeadIds);
    for (const row of (extra.data ?? []) as Record<string, unknown>[]) {
      leadName.set(String(row.id), String(row.student_name));
    }
  }

  const itemsByChecklist = new Map<string, Array<{ id: string; title: string; status: string }>>();
  for (const item of (itemsRes.data ?? []) as Record<string, unknown>[]) {
    const cid = String(item.checklist_id);
    const list = itemsByChecklist.get(cid) ?? [];
    list.push({
      id: String(item.id),
      title: String(item.title),
      status: String(item.status),
    });
    itemsByChecklist.set(cid, list);
  }

  const checklists: ChecklistRow[] = ((checklistsRes.data ?? []) as Record<string, unknown>[]).map((c) => ({
    id: String(c.id),
    lead_id: String(c.lead_id),
    lead_name: leadName.get(String(c.lead_id)) ?? "Student",
    country: (c.country as string | null) ?? null,
    counsellor: profile.fullName,
    status: String(c.status),
    items: itemsByChecklist.get(String(c.id)) ?? [],
  }));

  const agreements: AgreementRow[] = ((agreementsRes.data ?? []) as Record<string, unknown>[]).map((a) => ({
    id: String(a.id),
    title: String(a.title),
    status: String(a.status),
    signer_name: (a.signer_name as string | null) ?? null,
    lead_name: a.lead_id ? leadName.get(String(a.lead_id)) ?? null : null,
    created_at: String(a.created_at),
  }));

  const interviews: InterviewRow[] = ((interviewsRes.data ?? []) as Record<string, unknown>[]).map((i) => ({
    id: String(i.id),
    kind: String(i.kind),
    lead_name: i.lead_id ? leadName.get(String(i.lead_id)) ?? null : null,
    scheduled_at: (i.scheduled_at as string | null) ?? null,
    outcome: (i.outcome as string | null) ?? null,
    notes: (i.notes as string | null) ?? null,
  }));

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
