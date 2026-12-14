import type { Metadata } from "next";
import { LeadAttachmentPanel } from "@/components/leads/lead-attachment-panel";
import { requireRole } from "@/lib/auth/server";
import { getLinkedStudentLead } from "@/lib/student/server";

export const metadata: Metadata = {
  title: "My Documents | Global Guidance",
};

export default async function StudentDocumentsPage() {
  const profile = await requireRole("student");
  const lead = await getLinkedStudentLead(profile.id);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">My Documents</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Upload and manage documents for your application. Only your counsellor and authorised
          staff can see these files.
        </p>
      </header>

      {!lead ? (
        <p className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 text-sm text-[var(--text-muted)]">
          No linked student record yet.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
            <LeadAttachmentPanel
              leadId={lead.id}
              category="documents"
              title="Application documents"
            />
          </section>
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
            <LeadAttachmentPanel
              leadId={lead.id}
              category="payments"
              title="Payment proofs"
            />
          </section>
        </div>
      )}
    </div>
  );
}
