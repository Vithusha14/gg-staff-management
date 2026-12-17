import type { Metadata } from "next";
import { StudentCommunicationPanel } from "@/components/student/student-communication-panel";
import { requireRole } from "@/lib/auth/server";
import { getCounsellor, getLinkedStudentLead } from "@/lib/student/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Communication | Global Guidance",
};

export default async function StudentCommunicationPage() {
  const profile = await requireRole("student");
  const lead = await getLinkedStudentLead(profile.id);
  const counsellor = await getCounsellor(lead?.assigned_to ?? null);

  let messages: Array<{
    id: string;
    sender_id: string;
    body: string;
    created_at: string;
    mine: boolean;
    sender_label: string;
  }> = [];

  if (lead) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("student_messages")
      .select("id, sender_id, body, created_at")
      .eq("lead_id", lead.id)
      .order("created_at", { ascending: true });

    messages = (data ?? []).map((row) => {
      const mine = row.sender_id === profile.id;
      return {
        id: String(row.id),
        sender_id: String(row.sender_id),
        body: String(row.body),
        created_at: String(row.created_at),
        mine,
        sender_label: mine ? "You" : counsellor?.fullName || "Counsellor",
      };
    });
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">Communication</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Private messages with your assigned Global Guidance counsellor.
        </p>
      </header>

      {!lead ? (
        <p className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 text-sm text-[var(--text-muted)]">
          No linked student record yet.
        </p>
      ) : (
        <StudentCommunicationPanel
          counsellorName={counsellor?.fullName ?? null}
          initialMessages={messages}
        />
      )}
    </div>
  );
}
