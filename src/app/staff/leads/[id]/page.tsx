import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import {
  getLead,
  getLeadFollowups,
  isLeadWorkflowReady,
} from "@/lib/leads/server";

import { LeadProfileEditor, type EditableLead } from "./lead-profile-editor";

export const instant = false;

export const metadata: Metadata = { title: "My Lead | Global Guidance" };

export default async function StaffLeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const profile = await requireRole("staff");
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;
  const { id } = await params;
  const supabase = await createClient();
  const [lead, followups, extra] = await Promise.all([
    getLead(id),
    getLeadFollowups(id),
    supabase.from("leads").select("*").eq("id", id).eq("assigned_to", profile.id).maybeSingle(),
  ]);
  if (!lead || lead.assigned_to !== profile.id) notFound();

  const row = (extra.data ?? {}) as Record<string, unknown>;
  const text = (v: unknown) => (v == null ? "" : String(v));
  const editable: EditableLead = {
    id: lead.id,
    name: lead.student_name,
    phone: text(lead.student_phone),
    email: text(lead.student_email),
    destination: text(row.destination),
    course: text(lead.course_interest),
    studyLevel: text(row.study_level),
    englishTest: text(row.english_test),
    source: text(lead.source),
    university: text(row.university),
    intake: text(row.intake),
    budget: text(row.budget),
    score: text(row.score),
    pipelineStage: text(row.pipeline_stage) || "new_enquiry",
    nextAction: text(row.next_action),
    notes: text(lead.notes),
    isFlagged: row.is_flagged === true,
    flagReason: text(row.flag_reason),
  };

  const callCount = followups.ok
    ? followups.followups.filter((f) => f.interaction_type === "call").length
    : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-500/30 bg-teal-500/10 px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">Lead workspace moved to Lead Centre</p>
          <p className="text-xs text-[var(--text-muted)]">
            Profile tabs, phone call records, notes, and timeline live there. This page keeps quick profile edit.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/staff/leads/centre?lead=${id}&tab=phone_calls`}
            className="gg-btn inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold"
          >
            <Phone className="size-4" aria-hidden />
            Call / Phone records{callCount ? ` (${callCount})` : ""}
          </Link>
          <Link
            href={`/staff/leads/centre?lead=${id}`}
            className="inline-flex h-10 items-center rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
          >
            Open Lead Centre
          </Link>
        </div>
      </div>
      <LeadProfileEditor lead={editable} />
    </div>
  );
}
